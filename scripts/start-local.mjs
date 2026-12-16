// `npm run db:start` and the end of `npm run db:reset`: start the local Supabase stack,
// make sure every container of it runs, store the Vault secrets and upload the demo
// attachments (seed.sql cannot upload files).
//
// Why not plain `supabase start`: after a reboot, Docker Desktop restarts most of the
// stack by itself (restart policy "unless-stopped"), but not the Edge Functions container
// (restart policy "no"). `supabase start` then finds a running stack, lists the Edge
// Functions under "Stopped services" and leaves them stopped. Publishing a list,
// announcements and every notification then fail with HTTP 503.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/local-stack.mjs';

/** project_id from supabase/config.toml; the CLI labels every container with it. */
function projectId() {
  const config = readFileSync(join(repoRoot, 'supabase', 'config.toml'), 'utf8');
  const match = /^project_id\s*=\s*"([^"]+)"/m.exec(config);
  if (!match) throw new Error('project_id is missing from supabase/config.toml');
  return match[1];
}

function docker(args) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/** Starts this project's containers that exist but are not running. Returns their names. */
function startStoppedContainers(project) {
  const stopped = docker([
    'ps',
    '--all',
    '--filter',
    `label=com.supabase.cli.project=${project}`,
    '--filter',
    'status=exited',
    '--filter',
    'status=created',
    '--format',
    '{{.Names}}',
  ])
    .split(/\r?\n/)
    .filter((name) => name !== '');

  for (const name of stopped) docker(['start', name]);
  return stopped;
}

try {
  execSync('npx supabase start', { cwd: repoRoot, stdio: 'inherit' });

  const started = startStoppedContainers(projectId());
  if (started.length > 0) {
    console.log(`\nStarted containers that were left stopped: ${started.join(', ')}`);
  }

  execSync('node scripts/setup-local-secrets.mjs', { cwd: repoRoot, stdio: 'inherit' });
  execSync('node scripts/seed-attachments.mjs', { cwd: repoRoot, stdio: 'inherit' });
} catch (err) {
  // `supabase start` and the secrets script print their own errors.
  if (err && typeof err === 'object' && 'stderr' in err && err.stderr) {
    console.error(String(err.stderr));
  }
  console.error('\nStarting the local stack failed. Is Docker Desktop running?');
  process.exit(1);
}
