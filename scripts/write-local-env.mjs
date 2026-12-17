// Creates the local, gitignored env files so a fresh clone works without manual copying.
//
//   supabase/.env             placeholders for env(...) values in config.toml (Twilio)
//   supabase/functions/.env   Edge Function env for the local stack (push URLs -> mock server)
//   apps/web/.env.local       local API URL + PUBLISHABLE key
//   apps/mobile/.env.local    local API URL + PUBLISHABLE key
//
// Existing files are never overwritten (pass --force to rewrite the two app files). An existing
// supabase/.env or supabase/functions/.env only gets the keys that its .env.example has gained.
// The SECRET key is never written anywhere by this script.
//
//   --functions-only   only the two supabase/ files (used by `npm run db:start`)
//   --lan   rewrite apps/mobile/.env.local with this computer's address on the local
//           network instead of 127.0.0.1, so a phone on the same Wi-Fi can reach the stack.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { localStatus, repoRoot } from './lib/local-stack.mjs';

const force = process.argv.includes('--force');
const lan = process.argv.includes('--lan');
const functionsOnly = process.argv.includes('--functions-only');

/** This computer's IPv4 address on the home or office network, or null. */
function lanAddress() {
  const virtual = /vEthernet|WSL|Docker|VirtualBox|VMware|Hyper-V|Loopback|Tailscale|ZeroTier/i;
  const candidates = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (virtual.test(name)) continue;
    for (const a of addresses ?? []) {
      if (a.family === 'IPv4' && !a.internal) candidates.push(a.address);
    }
  }
  const isPrivate = (ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return candidates.find(isPrivate) ?? candidates[0] ?? null;
}

// How the Edge Function containers reach the mock push server on the host.
// Docker Desktop (Windows, macOS) resolves host.docker.internal by itself. On a plain Linux
// Docker engine (CI) set MOCK_PUSH_HOST to the docker0 address, usually 172.17.0.1.
const mockPushHost = process.env.MOCK_PUSH_HOST;

const KEY_RE = /^([A-Z0-9_]+)=/;

function copyExample(dir) {
  const target = join(repoRoot, dir, '.env');
  const example = join(repoRoot, dir, '.env.example');
  let content = readFileSync(example, 'utf8');
  if (mockPushHost) content = content.replaceAll('host.docker.internal', mockPushHost);

  if (!existsSync(target)) {
    writeFileSync(target, content, 'utf8');
    console.log(`Created  ${dir}/.env (from .env.example)`);
    return;
  }

  // An older .env keeps every value it has; only the keys that .env.example has gained since
  // are appended, with their example values.
  const current = readFileSync(target, 'utf8');
  const have = new Set(
    current
      .split(/\r?\n/)
      .map((line) => KEY_RE.exec(line)?.[1])
      .filter(Boolean),
  );
  const missing = content.split(/\r?\n/).filter((line) => {
    const key = KEY_RE.exec(line)?.[1];
    return key !== undefined && !have.has(key);
  });
  if (missing.length === 0) {
    console.log(`Kept     ${dir}/.env`);
    return;
  }
  writeFileSync(
    target,
    `${current.replace(/\s*$/, '')}\n\n# Added from .env.example\n${missing.join('\n')}\n`,
    'utf8',
  );
  const keys = missing.map((line) => KEY_RE.exec(line)?.[1]).join(', ');
  console.log(`Updated  ${dir}/.env (added ${keys})`);
}

/** Fills NAME=value lines of the example with real local values. */
function writeAppEnv(dir, values, overwrite = force) {
  const target = join(repoRoot, dir, '.env.local');
  if (existsSync(target) && !overwrite) {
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
  console.log(`Wrote    ${dir}/.env.local`);
}

copyExample('supabase');
copyExample(join('supabase', 'functions'));
if (functionsOnly) process.exit(0);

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
// A phone cannot use 127.0.0.1: that is the phone itself. With --lan the mobile app gets
// this computer's address on the local network. Re-run it if the address changes.
let mobileUrl = status.API_URL;
if (lan) {
  const address = lanAddress();
  if (!address) {
    console.error('Could not find a local network address. Is this computer connected?');
    process.exit(1);
  }
  const url = new URL(status.API_URL);
  url.hostname = address;
  mobileUrl = url.origin;
  console.log(`Mobile app will use ${mobileUrl}`);
}

writeAppEnv(
  join('apps', 'mobile'),
  {
    EXPO_PUBLIC_SUPABASE_URL: mobileUrl,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  },
  force || lan,
);
