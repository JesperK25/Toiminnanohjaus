// Fails when the monorepo contains more than one copy of react, react-dom or react-native.
// Expo does not support duplicate React Native versions, and duplicate React copies in one
// app cause "invalid hook call" errors at runtime. Both apps pin react@19.3.0 exactly.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/local-stack.mjs';

const PACKAGES = ['react', 'react-dom', 'react-native'];

/** Every node_modules directory that npm may have created: the root one and nested ones. */
function nodeModulesDirs() {
  const dirs = [join(repoRoot, 'node_modules')];
  for (const group of ['apps', 'packages']) {
    const base = join(repoRoot, group);
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) dirs.push(join(base, name, 'node_modules'));
  }
  return dirs.filter((dir) => existsSync(dir));
}

let failed = false;
for (const name of PACKAGES) {
  const copies = [];
  for (const dir of nodeModulesDirs()) {
    const manifest = join(dir, name, 'package.json');
    if (existsSync(manifest)) {
      copies.push({ dir, version: JSON.parse(readFileSync(manifest, 'utf8')).version });
    }
  }
  if (copies.length === 1) {
    console.log(`ok  ${name}@${copies[0].version}`);
  } else {
    failed = true;
    console.error(`FAIL ${name}: expected exactly one copy, found ${copies.length}`);
    for (const copy of copies) console.error(`     ${copy.version}  ${copy.dir}`);
  }
}

if (failed) {
  console.error(
    '\nPin the same exact version in apps/web and apps/mobile, then run `npm install`.',
  );
  process.exit(1);
}
