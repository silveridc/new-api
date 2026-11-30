import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'typescript-migration.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const legacy = new Set(manifest.legacyFiles);
const errors = [];
const configuration = JSON.parse(
  await readFile(path.join(root, 'tsconfig.json'), 'utf8'),
);
if (manifest.phase === 'full-typescript') {
  if (legacy.size > 0)
    errors.push('The completed migration cannot allow legacy JS/JSX paths.');
  if (configuration.compilerOptions?.allowJs !== false) {
    errors.push('The completed migration must keep allowJs disabled.');
  }
}
if (
  configuration.compilerOptions?.strict !== true ||
  configuration.compilerOptions?.noEmit !== true
) {
  errors.push('Classic requires strict, no-emit TypeScript checking.');
}

async function collect(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collect(file)));
    else if (entry.isFile() && /\.(?:js|jsx|ts|tsx)$/.test(entry.name))
      files.push(file);
  }
  return files;
}

if (legacy.size !== manifest.legacyFiles.length)
  errors.push('The legacy JS path list contains duplicates.');
for (const name of legacy) {
  if (
    !name.startsWith('src/') ||
    !/\.jsx?$/.test(name) ||
    name.includes('..')
  ) {
    errors.push(`Invalid legacy path: ${name}`);
  }
}
const files = await collect(path.join(root, 'src'));
const remaining = files
  .filter((file) => /\.jsx?$/.test(file))
  .map((file) => path.relative(root, file).split(path.sep).join('/'))
  .sort();
const current = new Set(remaining);
for (const name of remaining) {
  if (!legacy.has(name))
    errors.push(`New JS/JSX source is forbidden; use TypeScript: ${name}`);
}
for (const name of legacy) {
  if (!current.has(name))
    errors.push(`Remove the migrated or deleted legacy path: ${name}`);
}

// Compare against the base revision, not the current commit's own allowlist.
// The first introduction has no previous manifest. Source archives without git
// still check that every remaining JS file exactly matches the local allowlist.
let previous;
const requestedBase = process.env.CLASSIC_MIGRATION_BASE;
const base =
  requestedBase && !/^0+$/.test(requestedBase) ? requestedBase : 'HEAD^';
try {
  execFileSync('git', ['rev-parse', '--verify', `${base}^{commit}`], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  try {
    previous = execFileSync(
      'git',
      ['show', `${base}:web/classic/typescript-migration.json`],
      {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
  } catch {
    // The base revision predates the migration manifest.
  }
} catch {
  if (requestedBase && !/^0+$/.test(requestedBase)) {
    errors.push(`Cannot resolve migration base revision: ${requestedBase}`);
  }
}
if (previous) {
  const allowed = new Set(JSON.parse(previous).legacyFiles);
  for (const name of legacy) {
    if (!allowed.has(name))
      errors.push(`A retired legacy path cannot be restored: ${name}`);
  }
}

const production = remaining.filter(
  (name) =>
    !name.includes('/__tests__/') && !/\.(?:test|spec)\.jsx?$/.test(name),
);
if (errors.length) {
  errors.forEach((message) => console.error(message));
  process.exitCode = 1;
} else {
  console.log(
    `Classic migration: ${production.length} production JS/JSX + ${remaining.length - production.length} test/support JS/JSX remain; ${files.length - remaining.length} TypeScript/declaration files checked.`,
  );
}
