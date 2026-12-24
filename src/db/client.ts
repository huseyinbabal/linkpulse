import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;

// Resolves to <root>/drizzle from both src/db/ (tsx) and dist/db/ (built).
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString });
  // An idle client can be dropped by the server (restart, admin kill). Without a listener the
  // pool's 'error' event is unhandled and crashes the process; the pool replaces the client itself.
  pool.on('error', (err) => {
    console.error('Postgres idle client error:', err.message);
  });
  return pool;
}

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema });
}

/** Applies pending migrations from drizzle/. Already-applied ones are skipped. */
export async function runMigrations(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

/** Resolves when the database answers a trivial query; rejects otherwise. */
export async function checkDb(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
