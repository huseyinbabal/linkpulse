import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createMemoryLinkRepository } from '../helpers/memory-repo.js';
import { loadWebAssets, type WebAssets } from '../../src/routes/web.js';

let web: WebAssets;
beforeAll(async () => {
  web = await loadWebAssets();
});

const app = () => createApp({ checkDb: async () => {}, web });

const CSP = "default-src 'self'";
// A src/href/url() or fetch target outside this origin (absolute or protocol-relative).
const EXTERNAL_REF =
  /(?:src|href|action)\s*=\s*["']?(?:[a-z]+:)?\/\/|url\(\s*["']?(?:[a-z]+:)?\/\/|fetch\(\s*["'`](?:[a-z]+:)?\/\//i;

describe('GET /', () => {
  it('serves the web form as HTML (SC9)', async () => {
    const res = await app().request('/');
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(html).toMatch(/<form[^>]*id="shorten"/);
    expect(html).toMatch(/<input[^>]*name="url"[^>]*required/);
    expect(html).toMatch(/<input[^>]*name="alias"/);
    expect(html).toContain('<label for="url"');
    expect(html).toContain('<label for="alias"');
    expect(html).toMatch(/<button[^>]*type="submit"/);
    expect(html).toContain('src="/static/app.js"');
    expect(html).toContain('href="/static/app.css"');
    // Result and error messages are announced to screen readers.
    expect(html).toMatch(/id="result"[^>]*aria-live="polite"/);
  });

  it('only allows same-origin resources (offline; no CDN)', async () => {
    const res = await app().request('/');

    expect(res.headers.get('content-security-policy')).toBe(CSP);
    expect(await res.text()).not.toMatch(EXTERNAL_REF);
  });
});

describe('GET /static/*', () => {
  it('serves app.js, which posts to /api/links and shows error.message', async () => {
    const res = await app().request('/static/app.js');
    const js = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/javascript/);
    expect(js).toContain("fetch('/api/links'");
    expect(js).toContain('error.message');
    expect(js).toContain('shortUrl');
    // Server data is inserted as text, never as HTML.
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    expect(js).not.toMatch(EXTERNAL_REF);
  });

  it('serves app.css', async () => {
    const res = await app().request('/static/app.css');

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/css/);
    expect(await res.text()).not.toMatch(EXTERNAL_REF);
  });

  it.each(['/static/index.html', '/static/../package.json', '/static/nope.js', '/static/'])(
    'returns 404 for %s (allowlist only)',
    async (path) => {
      expect((await app().request(path)).status).toBe(404);
    },
  );
});

describe('wiring', () => {
  it('has no / route without web assets', async () => {
    expect((await createApp({ checkDb: async () => {} }).request('/')).status).toBe(404);
  });

  it('keeps / and /static/* ahead of the redirect route', async () => {
    const withLinks = createApp({
      checkDb: async () => {},
      web,
      links: {
        repo: createMemoryLinkRepository(),
        generateCode: () => 'abc1234',
        baseUrl: 'http://lp.test',
      },
    });

    expect((await withLinks.request('/')).status).toBe(200);
    expect((await withLinks.request('/static/app.js')).status).toBe(200);
  });
});
