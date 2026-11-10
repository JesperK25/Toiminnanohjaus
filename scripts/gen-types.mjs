// Generates TypeScript types from the LOCAL database schema and writes them to
//   packages/shared/src/database.types.ts          (web, mobile, tests)
//   supabase/functions/_shared/database.types.ts   (Edge Functions; they cannot import packages/)
//
//   npm run db:types          write the files
//   npm run db:types:check    exit 1 if the committed files differ (used in CI)
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/local-stack.mjs';

const targets = [
  join(repoRoot, 'packages', 'shared', 'src', 'database.types.ts'),
  join(repoRoot, 'supabase', 'functions', '_shared', 'database.types.ts'),
];
const check = process.argv.includes('--check');

const HEADER = `// GENERATED FILE - do not edit by hand.
// Regenerate with \`npm run db:types\` after changing a migration.

`;

function normalise(text) {
  return `${text.replace(/\r\n/g, '\n').trimEnd()}\n`;
}

let generated;
try {
  generated = execSync('npx supabase gen types typescript --schema public', {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
} catch (err) {
  console.error(
    'Type generation failed. Is the local stack running? Start it with `npm run db:start`.',
  );
  if (err && typeof err === 'object' && 'stderr' in err) console.error(String(err.stderr));
  process.exit(1);
}

const start = generated.indexOf('export type Json');
if (start === -1) {
  console.error('Unexpected output from `supabase gen types`:\n', generated.slice(0, 500));
  process.exit(1);
}
const content = normalise(HEADER + generated.slice(start));

let stale = false;
for (const file of targets) {
  const current = existsSync(file) ? normalise(readFileSync(file, 'utf8')) : null;
  if (current === content) continue;
  if (check) {
    stale = true;
    console.error(`Out of date: ${file}`);
  } else {
    writeFileSync(file, content, 'utf8');
    console.log(`Wrote ${file}`);
  }
}

if (check && stale) {
  console.error('\nDatabase types are out of date. Run `npm run db:types` and commit the result.');
  process.exit(1);
}
console.log(check ? 'Database types are up to date.' : 'Done.');
