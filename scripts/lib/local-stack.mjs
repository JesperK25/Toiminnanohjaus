// Helpers for talking to the LOCAL Supabase stack from Node scripts.
// Cross-platform: no bash, no jq. Works on Windows, macOS and Linux.
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function run(command) {
  return execSync(command, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * Connection details of the running local stack, from `supabase status -o json`.
 * Throws a clear error when the stack is not running.
 */
export function localStatus() {
  let out;
  try {
    out = run('npx supabase status -o json');
  } catch {
    throw new Error(
      'The local Supabase stack is not running. Start Docker Desktop, then run `npm run db:start`.',
    );
  }
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error(`Could not read \`supabase status\` output:\n${out}`);
  }
  const status = JSON.parse(out.slice(start, end + 1));
  for (const key of ['API_URL', 'PUBLISHABLE_KEY', 'SECRET_KEY']) {
    if (!status[key]) throw new Error(`\`supabase status\` did not report ${key}.`);
  }
  return status;
}

/** Runs SQL against the local database through the CLI (no psql needed on the host). */
export function runLocalSql(sql) {
  const dir = mkdtempSync(join(tmpdir(), 'kotiohjaus-sql-'));
  const file = join(dir, 'query.sql');
  try {
    writeFileSync(file, sql, 'utf8');
    return run(`npx supabase db query --file "${file}"`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
