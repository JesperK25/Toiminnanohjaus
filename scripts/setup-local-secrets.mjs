// Stores the two Vault secrets that database triggers and pg_cron jobs need to call
// Edge Functions on the LOCAL stack:
//   project_url  the API gateway as seen from inside the database container
//   secret_key   the local secret API key, sent in the `apikey` header
//
// They are read from `supabase status`, so no key is ever written into a migration,
// the seed or any committed file. `supabase db reset` wipes Vault, so run this after it
// (`npm run db:reset` and `npm run db:start` do that for you).
//
// For a hosted project, create the same two secrets by hand in the Vault UI or with
// vault.create_secret(), using the project URL and a secret key from the dashboard.
import { localStatus, runLocalSql } from './lib/local-stack.mjs';

// Docker network alias of the API gateway (Kong) inside the local stack.
const INTERNAL_API_URL =
  process.env.SUPABASE_INTERNAL_API_URL ?? 'http://api.supabase.internal:8000';

function sqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function upsertSecret(name, value, description) {
  return `
  select id into v_id from vault.secrets where name = ${sqlLiteral(name)};
  if v_id is null then
    perform vault.create_secret(${sqlLiteral(value)}, ${sqlLiteral(name)}, ${sqlLiteral(description)});
  else
    perform vault.update_secret(v_id, ${sqlLiteral(value)});
  end if;`;
}

try {
  const status = localStatus();
  runLocalSql(`
do $$
declare
  v_id uuid;
begin
  ${upsertSecret('project_url', INTERNAL_API_URL, 'Base URL that triggers and cron jobs use to call Edge Functions')}
  ${upsertSecret('secret_key', status.SECRET_KEY, 'Secret API key sent in the apikey header to Edge Functions')}
end;
$$;`);
  console.log('Vault secrets set for the local stack: project_url, secret_key.');
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
