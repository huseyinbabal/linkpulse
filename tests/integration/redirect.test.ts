import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { generateCode } from '../../src/links/code-generator.js';
import type { Db } from '../../src/db/client.js';
import { createPgLinkRepository, type LinkRepository } from '../../src/links/repository.js';
import { loadDocsAssets, type DocsAssets } from '../../src/routes/docs.js';
import { expectToMatchContract } from '../helpers/contract.js';
import { createTestDb, truncateLinks } from '../helpers/test-db.js';

let pool: pg.Pool;
let db: Db;
let repo: LinkRepository;
let docs: DocsAssets;
beforeAll(async () => {
  ({ pool, db } = await createTestDb());
  repo = createPgLinkRepository(db);
  docs = await loadDocsAssets();
});
afterAll(() => pool.end());
beforeEach(() => truncateLinks(pool));

function app(linksRepo: LinkRepository = repo) {
  return createApp({
    checkDb: async () => {},
    links: { repo: linksRepo, generateCode, baseUrl: 'http://lp.test' },
    docs,
  });
}

async function createShortLink(url: string): Promise<string> {
  const res = await app().request('/api/links', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { code: string }).code;
}

describe('GET /:code', () => {
  it('redirects a created link to its original URL with 302 (SC2)', async () => {
    const code = await createShortLink('https://example.com/some/long/path?x=1&y=2#frag');

    const res = await app().request(`/${code}`);

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://example.com/some/long/path?x=1&y=2#frag');
    await expectToMatchContract(res, 'resolveLink');
  });

  it('keeps the URL exactly as stored (no trailing slash added)', async () => {
    const code = await createShortLink('https://google.com');

    const res = await app().request(`/${code}`);

    expect(res.headers.get('location')).toBe('https://google.com');
  });

  it('percent-encodes non-ASCII URLs so the Location header is valid', async () => {
    const code = await createShortLink('https://例え.jp/ğüş?q=ç');

    const res = await app().request(`/${code}`);

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://xn--r8jz45g.jp/%C4%9F%C3%BC%C5%9F?q=%C3%A7');
    await expectToMatchContract(res, 'resolveLink');
  });

  it('returns a 404 HTML page for an unknown code (SC6)', async () => {
    const res = await app().request('/doesnotexist');

    expect(res.status).toBe(404);
    expect(await expectToMatchContract(res, 'resolveLink')).toContain('Link not found');
  });

  it('is case-sensitive', async () => {
    const code = await createShortLink('https://example.com');
    const otherCase = code === code.toLowerCase() ? code.toUpperCase() : code.toLowerCase();

    const res = await app().request(`/${otherCase}`);

    expect(res.status).toBe(otherCase === code ? 302 : 404);
  });

  it.each(['/favicon.ico', `/${'a'.repeat(33)}`, '/%C3%BC'])(
    'returns the 404 page for %s, which can never be a code',
    async (path) => {
      const res = await app().request(path);

      expect(res.status).toBe(404);
      await expectToMatchContract(res, 'resolveLink');
    },
  );

  it('returns a 500 HTML page when the lookup fails, without leaking details', async () => {
    const failing: LinkRepository = {
      insertIfAbsent: async () => null,
      findByCode: async () => {
        throw new Error('connection refused: secret-host:5432');
      },
    };

    const res = await app(failing).request('/abc1234');

    expect(res.status).toBe(500);
    const html = (await expectToMatchContract(res, 'resolveLink')) as string;
    expect(html).not.toContain('secret-host');
  });
});

describe('routes registered before /:code still win', () => {
  it.each([
    ['/health', 200],
    ['/openapi.yaml', 200],
    ['/docs', 200],
    ['/docs/assets/swagger-ui.css', 200],
  ])('GET %s returns %i', async (path, status) => {
    const res = await app().request(path);

    expect(res.status).toBe(status);
  });

  it('POST /api/links still creates links', async () => {
    const res = await app().request('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com' }),
    });

    expect(res.status).toBe(201);
  });
});
