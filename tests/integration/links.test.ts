import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { generateCode } from '../../src/links/code-generator.js';
import type { Db } from '../../src/db/client.js';
import { createPgLinkRepository, type LinkRepository } from '../../src/links/repository.js';
import { expectToMatchContract } from '../helpers/contract.js';
import { createTestDb, truncateLinks } from '../helpers/test-db.js';

const BASE_URL = 'http://lp.test';

let pool: pg.Pool;
let db: Db;
let repo: LinkRepository;
beforeAll(async () => {
  ({ pool, db } = await createTestDb());
  repo = createPgLinkRepository(db);
});
afterAll(() => pool.end());
beforeEach(() => truncateLinks(pool));

function appWith(overrides: { repo?: LinkRepository; generateCode?: () => string } = {}) {
  return createApp({
    checkDb: async () => {},
    links: { repo, generateCode, baseUrl: BASE_URL, ...overrides },
  });
}

function post(app: ReturnType<typeof appWith>, body: string, contentType = 'application/json') {
  return app.request('/api/links', {
    method: 'POST',
    headers: { 'content-type': contentType },
    body,
  });
}

const json = (value: unknown) => JSON.stringify(value);

describe('POST /api/links', () => {
  it('creates a link with a random 7-character code and stores it (SC1)', async () => {
    const res = await post(appWith(), json({ url: 'https://example.com/some/long/path?x=1' }));

    expect(res.status).toBe(201);
    const body = (await expectToMatchContract(res, 'createLink')) as Record<string, string>;
    expect(body.code).toMatch(/^[0-9A-Za-z]{7}$/);
    expect(body.shortUrl).toBe(`${BASE_URL}/${body.code}`);
    expect(body.url).toBe('https://example.com/some/long/path?x=1');

    const { rows } = await pool.query('SELECT url, is_custom FROM links WHERE code = $1', [
      body.code,
    ]);
    expect(rows).toEqual([{ url: 'https://example.com/some/long/path?x=1', is_custom: false }]);
  });

  it('gives the same URL a new code every time (SC7)', async () => {
    const app = appWith();

    const first = await post(app, json({ url: 'https://same.example' }));
    const second = await post(app, json({ url: 'https://same.example' }));

    const a = (await expectToMatchContract(first, 'createLink')) as { code: string };
    const b = (await expectToMatchContract(second, 'createLink')) as { code: string };
    expect(a.code).not.toBe(b.code);
  });

  it.each([
    ['missing url', {}],
    ['relative url', { url: '/path' }],
    ['javascript: url', { url: 'javascript:alert(1)' }],
    ['data: url', { url: 'data:text/html,hi' }],
    ['ftp: url', { url: 'ftp://example.com' }],
    ['over-long url', { url: `https://example.com/${'a'.repeat(2048)}` }],
  ])('rejects %s with 400 INVALID_URL (SC5)', async (_label, payload) => {
    const res = await post(appWith(), json(payload));

    expect(res.status).toBe(400);
    expect(await expectToMatchContract(res, 'createLink')).toMatchObject({
      error: { code: 'INVALID_URL', type: 'https://linkpulse.local/errors/invalid-url' },
    });
  });

  it.each([
    ['malformed JSON', '{"url": '],
    ['an empty body', ''],
    ['a JSON array', json([{ url: 'https://example.com' }])],
    ['unknown fields', json({ url: 'https://example.com', extra: 1 })],
  ])('rejects %s with 400 INVALID_BODY (SC5)', async (_label, raw) => {
    const res = await post(appWith(), raw);

    expect(res.status).toBe(400);
    expect(await expectToMatchContract(res, 'createLink')).toMatchObject({
      error: { code: 'INVALID_BODY', type: 'https://linkpulse.local/errors/invalid-body' },
    });
  });

  it('stores nothing when the request is invalid', async () => {
    await post(appWith(), json({ url: 'javascript:alert(1)' }));

    const { rows } = await pool.query('SELECT count(*)::int AS n FROM links');
    expect(rows[0]).toEqual({ n: 0 });
  });

  it('returns 500 INTERNAL_ERROR when every generated code collides', async () => {
    await repo.insertIfAbsent({ code: 'always0', url: 'https://old.example', isCustom: false });

    const res = await post(
      appWith({ generateCode: () => 'always0' }),
      json({ url: 'https://new.example' }),
    );

    expect(res.status).toBe(500);
    expect(await expectToMatchContract(res, 'createLink')).toMatchObject({
      error: { code: 'INTERNAL_ERROR', type: 'https://linkpulse.local/errors/internal-error' },
    });
  });

  it('returns 500 INTERNAL_ERROR without leaking details when the database fails', async () => {
    const failingRepo: LinkRepository = {
      insertIfAbsent: async () => {
        throw new Error('connection refused: secret-host:5432');
      },
      findByCode: async () => null,
    };

    const res = await post(appWith({ repo: failingRepo }), json({ url: 'https://a.example' }));

    expect(res.status).toBe(500);
    const body = await expectToMatchContract(res, 'createLink');
    expect(body).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
    expect(JSON.stringify(body)).not.toContain('secret-host');
  });

  it('is not mounted without links dependencies', async () => {
    const res = await createApp({ checkDb: async () => {} }).request('/api/links', {
      method: 'POST',
      body: json({ url: 'https://a.example' }),
    });

    expect(res.status).toBe(404);
  });
});
