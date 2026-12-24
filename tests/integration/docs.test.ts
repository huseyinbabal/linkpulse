import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadDocsAssets, type DocsAssets } from '../../src/routes/docs.js';

const openapiFile = readFileSync(new URL('../../openapi.yaml', import.meta.url), 'utf8');

let docs: DocsAssets;
beforeAll(async () => {
  docs = await loadDocsAssets();
});

const app = () => createApp({ checkDb: async () => {}, docs });

describe('GET /openapi.yaml', () => {
  it('serves the contract byte-for-byte as application/yaml', async () => {
    const res = await app().request('/openapi.yaml');

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/yaml/);
    expect(await res.text()).toBe(openapiFile);
  });
});

describe('GET /docs', () => {
  it('serves an HTML page that starts Swagger UI on /openapi.yaml', async () => {
    const res = await app().request('/docs');
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(html).toContain('href="/docs/assets/swagger-ui.css"');
    expect(html).toContain('src="/docs/assets/swagger-ui-bundle.js"');
    expect(html).toContain("url: '/openapi.yaml'");
  });

  it('works offline: no external URLs and the online validator is off', async () => {
    const html = await (await app().request('/docs')).text();

    expect(html).not.toMatch(/https?:\/\//);
    expect(html).toContain('validatorUrl: null');
  });
});

describe('GET /docs/assets/*', () => {
  it.each([
    ['swagger-ui.css', /^text\/css/],
    ['swagger-ui-bundle.js', /^text\/javascript/],
  ])('serves %s from swagger-ui-dist', async (file, contentType) => {
    const expected = readFileSync(join(docs.assetDir, file), 'utf8');

    const res = await app().request(`/docs/assets/${file}`);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(contentType);
    expect(await res.text()).toBe(expected);
  });

  it('the stylesheet pulls in nothing external', async () => {
    const css = await (await app().request('/docs/assets/swagger-ui.css')).text();

    expect(css).not.toMatch(/@import|url\(\s*['"]?https?:/);
  });

  it.each([
    '/docs/assets/index.html',
    '/docs/assets/swagger-initializer.js',
    '/docs/assets/package.json',
    '/docs/assets/%2e%2e%2fpackage.json',
    '/docs/assets/..%2F..%2Fpackage.json',
  ])('returns 404 for %s', async (path) => {
    const res = await app().request(path);

    expect(res.status).toBe(404);
  });
});

describe('without docs assets', () => {
  it('does not mount the docs routes', async () => {
    const res = await createApp({ checkDb: async () => {} }).request('/openapi.yaml');

    expect(res.status).toBe(404);
  });
});
