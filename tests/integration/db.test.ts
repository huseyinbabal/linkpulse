import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { checkDb, createDb, createPool, runMigrations, type Db } from '../../src/db/client.js';

interface ColumnInfo {
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
}

describe('database setup', () => {
  const pool = createPool(inject('databaseUrl'));
  let db: Db;
  beforeAll(() => {
    db = createDb(pool);
  });
  afterAll(() => pool.end());

  it('creates the links table from migrations, matching the V1 table exactly', async () => {
    await runMigrations(db);

    const { rows } = await pool.query<ColumnInfo>(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'links' ORDER BY ordinal_position`,
    );
    expect(rows).toEqual([
      { column_name: 'code', data_type: 'text', is_nullable: 'NO', column_default: null },
      { column_name: 'url', data_type: 'text', is_nullable: 'NO', column_default: null },
      {
        column_name: 'is_custom',
        data_type: 'boolean',
        is_nullable: 'NO',
        column_default: 'false',
      },
      {
        column_name: 'created_at',
        data_type: 'timestamp with time zone',
        is_nullable: 'NO',
        column_default: 'now()',
      },
    ]);

    const pk = await pool.query<{ conname: string; def: string }>(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
       WHERE conrelid = 'public.links'::regclass AND contype = 'p'`,
    );
    expect(pk.rows).toEqual([{ conname: 'links_pkey', def: 'PRIMARY KEY (code)' }]);
  });

  it('runs migrations idempotently and records each one once', async () => {
    await runMigrations(db);
    await runMigrations(db);

    const { rows } = await pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations',
    );
    expect(rows[0]?.n).toBe(1);
  });

  it('adopts a table that already exists (the V1 dev database) without touching its rows', async () => {
    const scratch = `adopt_${Date.now()}`;
    await pool.query(`CREATE DATABASE ${scratch}`);
    const url = new URL(inject('databaseUrl'));
    url.pathname = `/${scratch}`;
    const legacyPool = createPool(url.toString());
    try {
      // Exactly what V1's db/schema.sql created, plus a row of existing data.
      await legacyPool.query(`CREATE TABLE links (
        code        TEXT PRIMARY KEY,
        url         TEXT NOT NULL,
        is_custom   BOOLEAN NOT NULL DEFAULT false,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await legacyPool.query(
        "INSERT INTO links (code, url) VALUES ('keepMe1', 'https://example.com/kept')",
      );

      await runMigrations(createDb(legacyPool));

      const kept = await legacyPool.query('SELECT code, url FROM links');
      expect(kept.rows).toEqual([{ code: 'keepMe1', url: 'https://example.com/kept' }]);
      const applied = await legacyPool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations',
      );
      expect(applied.rows[0]?.n).toBe(1);
    } finally {
      await legacyPool.end();
      await pool.query(`DROP DATABASE IF EXISTS ${scratch}`);
    }
  });

  it('checkDb resolves when the database is reachable', async () => {
    await expect(checkDb(db)).resolves.toBeUndefined();
  });

  it('survives the server terminating an idle pooled connection', async () => {
    const victim = createPool(inject('databaseUrl'));
    try {
      const { rows } = await victim.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const pid = rows[0]?.pid;

      // Without a pool 'error' listener this emits an unhandled 'error' event and kills the process.
      await pool.query('SELECT pg_terminate_backend($1)', [pid]);
      await new Promise((resolve) => setTimeout(resolve, 200));

      await expect(checkDb(createDb(victim))).resolves.toBeUndefined();
    } finally {
      await victim.end();
    }
  });

  it('checkDb rejects when the database is unreachable', async () => {
    const deadPool = createPool('postgres://linkpulse:linkpulse@127.0.0.1:1/nowhere');
    try {
      await expect(checkDb(createDb(deadPool))).rejects.toThrow();
    } finally {
      await deadPool.end();
    }
  });
});
