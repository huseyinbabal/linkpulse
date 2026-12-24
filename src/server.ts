import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { checkDb, createDb, createPool, runMigrations } from './db/client.js';
import { generateCode } from './links/code-generator.js';
import { createPgLinkRepository } from './links/repository.js';
import { loadDocsAssets } from './routes/docs.js';
import { loadWebAssets } from './routes/web.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const db = createDb(pool);

try {
  await runMigrations(db);
} catch (err) {
  console.error(
    `Could not prepare the database at ${new URL(config.databaseUrl).host}. Is it running? (npm run db:up)`,
  );
  console.error(err);
  await pool.end();
  process.exit(1);
}

const app = createApp({
  checkDb: () => checkDb(db),
  links: { repo: createPgLinkRepository(db), generateCode, baseUrl: config.baseUrl },
  docs: await loadDocsAssets(),
  web: await loadWebAssets(),
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`LinkPulse listening on http://localhost:${info.port} (base URL ${config.baseUrl})`);
});

function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
