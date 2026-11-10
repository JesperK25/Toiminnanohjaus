// Creates the local, gitignored env files so a fresh clone works without manual copying.
//
//   supabase/.env             placeholders for env(...) values in config.toml (Twilio)
//   supabase/functions/.env   Edge Function env for the local stack (push URLs -> mock server)
//   apps/web/.env.local       local API URL + PUBLISHABLE key
//   apps/mobile/.env.local    local API URL + PUBLISHABLE key
//
// Existing files are never overwritten (pass --force to rewrite the two app files).
// The SECRET key is never written anywhere by this script.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { localStatus, repoRoot } from './lib/local-stack.mjs';

const force = process.argv.includes('--force');

// How the Edge Function containers reach the mock push server on the host.
// Docker Desktop (Windows, macOS) resolves host.docker.internal by itself. On a plain Linux
// Docker engine (CI) set MOCK_PUSH_HOST to the docker0 address, usually 172.17.0.1.
const mockPushHost = process.env.MOCK_PUSH_HOST;

function copyExample(dir) {
  const target = join(repoRoot, dir, '.env');
  const example = join(repoRoot, dir, '.env.example');
  if (existsSync(target)) {
    console.log(`Kept     ${dir}/.env`);
    return;
  }
  if (mockPushHost) {
    const content = readFileSync(example, 'utf8').replaceAll('host.docker.internal', mockPushHost);
    writeFileSync(target, content, 'utf8');
  } else {
    copyFileSync(example, target);
  }
  console.log(`Created  ${dir}/.env (from .env.example)`);
}

/** Fills NAME=value lines of the example with real local values. */
function writeAppEnv(dir, values) {
  const target = join(repoRoot, dir, '.env.local');
  if (existsSync(target) && !force) {
    console.log(`Kept     ${dir}/.env.local (use --force to rewrite)`);
    return;
  }
  const example = readFileSync(join(repoRoot, dir, '.env.example'), 'utf8');
  const content = example
    .split(/\r?\n/)
    .map((line) => {
      const match = /^([A-Z0-9_]+)=/.exec(line);
      return match && match[1] in values ? `${match[1]}=${values[match[1]]}` : line;
    })
    .join('\n');
  writeFileSync(target, content, 'utf8');
  console.log(`Created  ${dir}/.env.local`);
}

copyExample('supabase');
copyExample(join('supabase', 'functions'));

let status;
try {
  status = localStatus();
} catch (err) {
  console.log(`\nSkipped the app env files: ${err instanceof Error ? err.message : err}`);
  console.log('Run `npm run env:local` again once the stack is running.');
  process.exit(0);
}

writeAppEnv(join('apps', 'web'), {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
});
writeAppEnv(join('apps', 'mobile'), {
  EXPO_PUBLIC_SUPABASE_URL: status.API_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
});
