import type pg from 'pg';
import { inject } from 'vitest';
import { createDb, createPool, runMigrations, type Db } from '../../src/db/client.js';

/**
 * Pool + Drizzle db for the Testcontainers Postgres started by tests/setup/postgres.ts, with all
 * migrations applied. Tests never connect to the Compose (dev) database or any fixed host/port,
 * because they truncate tables. The raw pool is kept for test-only assertions and cleanup.
 */
export async function createTestDb(): Promise<{ pool: pg.Pool; db: Db }> {
  const pool = createPool(inject('databaseUrl'));
  const db = createDb(pool);
  await runMigrations(db);
  return { pool, db };
}

export async function truncateLinks(pool: pg.Pool): Promise<void> {
  await pool.query('TRUNCATE links');
}
