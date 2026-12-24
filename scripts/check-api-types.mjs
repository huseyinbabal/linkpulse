// Fails when src/api/openapi.gen.ts is out of date with openapi.yaml.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const cli = join(require.resolve('openapi-typescript/package.json'), '..', 'bin', 'cli.js');
const committed = 'src/api/openapi.gen.ts';
const dir = mkdtempSync(join(tmpdir(), 'linkpulse-api-check-'));
const fresh = join(dir, 'openapi.gen.ts');

try {
  execFileSync(process.execPath, [cli, 'openapi.yaml', '-o', fresh], { stdio: 'pipe' });
  if (readFileSync(fresh, 'utf8') !== readFileSync(committed, 'utf8')) {
    console.error(`${committed} is out of date with openapi.yaml. Run: npm run api:types`);
    process.exit(1);
  }
  console.log(`${committed} is up to date with openapi.yaml`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
