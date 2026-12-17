import type pg from 'pg';
import { loadConfig } from '../../src/config.js';
import { applySchema, createPool } from '../../src/db.js';

/**
 * Pool for the integration-test database. Uses TEST_DATABASE_URL only, never DATABASE_URL,
 * because tests truncate tables.
 */
export async function createTestPool(): Promise<pg.Pool> {
  const pool = createPool(loadConfig().testDatabaseUrl);
  await applySchema(pool);
  return pool;
}

export async function truncateLinks(pool: pg.Pool): Promise<void> {
  await pool.query('TRUNCATE links');
}
