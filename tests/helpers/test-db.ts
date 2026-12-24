import type pg from 'pg';
import { inject } from 'vitest';
import { applySchema, createPool } from '../../src/db.js';

/**
 * Pool for the Testcontainers Postgres started by tests/setup/postgres.ts. Tests never connect to
 * the Compose (dev) database or any fixed host/port, because they truncate tables.
 */
export async function createTestPool(): Promise<pg.Pool> {
  const pool = createPool(inject('databaseUrl'));
  await applySchema(pool);
  return pool;
}

export async function truncateLinks(pool: pg.Pool): Promise<void> {
  await pool.query('TRUNCATE links');
}
