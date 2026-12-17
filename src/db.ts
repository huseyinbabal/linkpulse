import { readFile } from 'node:fs/promises';
import pg from 'pg';

// Resolves to <root>/db/schema.sql from both src/ (tsx) and dist/ (built).
const SCHEMA_PATH = new URL('../db/schema.sql', import.meta.url);

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString });
  // An idle client can be dropped by the server (restart, admin kill). Without a listener the
  // pool's 'error' event is unhandled and crashes the process; the pool replaces the client itself.
  pool.on('error', (err) => {
    console.error('Postgres idle client error:', err.message);
  });
  return pool;
}

/** Creates the tables if they don't exist. Safe to run on every startup. */
export async function applySchema(pool: pg.Pool): Promise<void> {
  const sql = await readFile(SCHEMA_PATH, 'utf8');
  await pool.query(sql);
}

/** Resolves when the database answers a trivial query; rejects otherwise. */
export async function checkDb(pool: pg.Pool): Promise<void> {
  await pool.query('SELECT 1');
}
