import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { applySchema, checkDb, createPool } from '../../src/db.js';

describe('database setup', () => {
  const pool = createPool(loadConfig().testDatabaseUrl);
  afterAll(() => pool.end());

  it('applies the schema idempotently', async () => {
    await applySchema(pool);
    await applySchema(pool);

    const { rows } = await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'links' ORDER BY ordinal_position`,
    );
    expect(rows.map((r) => r.column_name)).toEqual(['code', 'url', 'is_custom', 'created_at']);
  });

  it('checkDb resolves when the database is reachable', async () => {
    await expect(checkDb(pool)).resolves.toBeUndefined();
  });

  it('survives the server terminating an idle pooled connection', async () => {
    const victim = createPool(loadConfig().testDatabaseUrl);
    try {
      const { rows } = await victim.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const pid = rows[0]?.pid;

      // Without a pool 'error' listener this emits an unhandled 'error' event and kills the process.
      await pool.query('SELECT pg_terminate_backend($1)', [pid]);
      await new Promise((resolve) => setTimeout(resolve, 200));

      await expect(checkDb(victim)).resolves.toBeUndefined();
    } finally {
      await victim.end();
    }
  });

  it('checkDb rejects when the database is unreachable', async () => {
    const deadPool = createPool('postgres://linkpulse:linkpulse@127.0.0.1:1/nowhere');
    try {
      await expect(checkDb(deadPool)).rejects.toThrow();
    } finally {
      await deadPool.end();
    }
  });
});
