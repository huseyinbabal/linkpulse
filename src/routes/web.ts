import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';

// Resolves to <root>/public/ from both src/routes/ (tsx) and dist/routes/ (built).
const PUBLIC_DIR = new URL('../../public/', import.meta.url);

/** The only files served under /static; any other path is a 404. */
const STATIC_FILES = {
  'app.js': 'text/javascript; charset=utf-8',
  'app.css': 'text/css; charset=utf-8',
} as const;
type StaticName = keyof typeof STATIC_FILES;

// Same-origin only: the page works offline and the browser blocks any external resource.
const CSP = "default-src 'self'";

export interface WebAssets {
  indexHtml: string;
  files: Record<StaticName, string>;
}

/** Reads the web form files once, so a missing file fails at startup. */
export async function loadWebAssets(): Promise<WebAssets> {
  const names = Object.keys(STATIC_FILES) as StaticName[];
  const contents = await Promise.all(
    names.map((name) => readFile(new URL(name, PUBLIC_DIR), 'utf8')),
  );
  return {
    indexHtml: await readFile(new URL('index.html', PUBLIC_DIR), 'utf8'),
    files: Object.fromEntries(names.map((name, i) => [name, contents[i]])) as Record<
      StaticName,
      string
    >,
  };
}

function isStaticName(name: string): name is StaticName {
  return Object.hasOwn(STATIC_FILES, name);
}

export function createWebRoutes(web: WebAssets): Hono {
  const routes = new Hono();

  routes.get('/', (c) => c.html(web.indexHtml, 200, { 'Content-Security-Policy': CSP }));

  routes.get('/static/:name', (c) => {
    const name = c.req.param('name');
    if (!isStaticName(name)) return c.notFound();
    return c.body(web.files[name], 200, {
      'Content-Type': STATIC_FILES[name],
      'Content-Security-Policy': CSP,
    });
  });

  return routes;
}
