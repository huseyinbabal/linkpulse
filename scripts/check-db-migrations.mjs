// Fails when src/db/schema.ts has changes that no committed migration in drizzle/ covers.
// Runs `drizzle-kit generate` against a temporary copy of drizzle/; a new migration there means
// the schema drifted. Offline: needs no database.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

// drizzle-kit's "exports" hide package.json, so resolve its CLI by path.
const cli = join('node_modules', 'drizzle-kit', 'bin.cjs');
const committed = 'drizzle';
const dir = mkdtempSync(join(tmpdir(), 'linkpulse-db-check-'));
const out = join(dir, 'out');

const sqlFiles = (folder) =>
  readdirSync(folder)
    .filter((f) => f.endsWith('.sql'))
    .sort();

try {
  cpSync(committed, out, { recursive: true });
  // drizzle-kit prefixes --out with "./", so it must be relative to the working directory.
  const result = spawnSync(
    process.execPath,
    [
      cli,
      'generate',
      '--dialect=postgresql',
      '--schema=./src/db/schema.ts',
      `--out=${relative(process.cwd(), out)}`,
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    console.error('db:check could not run drizzle-kit generate (see output above).');
    process.exit(1);
  }
  const added = sqlFiles(out).filter((f) => !sqlFiles(committed).includes(f));
  if (added.length > 0) {
    console.error(
      `src/db/schema.ts has changes without a migration (would generate: ${added.join(', ')}).` +
        ' Run: npm run db:generate, and commit drizzle/ with the schema change.',
    );
    process.exit(1);
  }
  console.log('drizzle/ migrations are up to date with src/db/schema.ts');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
