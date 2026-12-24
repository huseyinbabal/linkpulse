import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { applySchema, checkDb, createPool } from './db.js';
import { generateCode } from './links/code-generator.js';
import { createPgLinkRepository } from './links/repository.js';
import { loadDocsAssets } from './routes/docs.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);

try {
  await applySchema(pool);
} catch (err) {
  console.error(
    `Could not prepare the database at ${new URL(config.databaseUrl).host}. Is it running? (npm run db:up)`,
  );
  console.error(err);
  await pool.end();
  process.exit(1);
}

const app = createApp({
  checkDb: () => checkDb(pool),
  links: { repo: createPgLinkRepository(pool), generateCode, baseUrl: config.baseUrl },
  docs: await loadDocsAssets(),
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
