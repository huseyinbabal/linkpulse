import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { Hono } from 'hono';

// absolute-path.js only resolves the folder; the package's main entry would load the whole
// Swagger UI bundle into Node.
const require = createRequire(import.meta.url);
const getSwaggerUiDistPath = require('swagger-ui-dist/absolute-path.js') as () => string;

// Resolves to <root>/openapi.yaml from both src/ (tsx) and dist/ (built).
const OPENAPI_PATH = new URL('../../openapi.yaml', import.meta.url);

/** The only swagger-ui-dist files that are served; any other path is a 404. */
const ASSETS = {
  'swagger-ui.css': 'text/css; charset=utf-8',
  'swagger-ui-bundle.js': 'text/javascript; charset=utf-8',
} as const;
type AssetName = keyof typeof ASSETS;

export interface DocsAssets {
  openapiYaml: string;
  assetDir: string;
  assets: Record<AssetName, string>;
}

/** Reads the contract and the Swagger UI assets once, so a missing file fails at startup. */
export async function loadDocsAssets(): Promise<DocsAssets> {
  const assetDir = getSwaggerUiDistPath();
  const names = Object.keys(ASSETS) as AssetName[];
  const contents = await Promise.all(names.map((name) => readFile(join(assetDir, name), 'utf8')));
  return {
    openapiYaml: await readFile(OPENAPI_PATH, 'utf8'),
    assetDir,
    assets: Object.fromEntries(names.map((name, i) => [name, contents[i]])) as Record<
      AssetName,
      string
    >,
  };
}

// Offline by design: no CDN, fonts or other external URLs, and validatorUrl: null keeps
// Swagger UI from sending the spec to validator.swagger.io.
const DOCS_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>LinkPulse API docs</title>
    <link rel="stylesheet" href="/docs/assets/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/docs/assets/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({ url: '/openapi.yaml', dom_id: '#swagger-ui', validatorUrl: null });
    </script>
  </body>
</html>
`;

function isAssetName(name: string): name is AssetName {
  return Object.hasOwn(ASSETS, name);
}

export function createDocsRoutes(docs: DocsAssets): Hono {
  const routes = new Hono();

  routes.get('/openapi.yaml', (c) =>
    c.body(docs.openapiYaml, 200, { 'Content-Type': 'application/yaml; charset=utf-8' }),
  );

  routes.get('/docs', (c) => c.html(DOCS_HTML));

  routes.get('/docs/assets/:name', (c) => {
    const name = c.req.param('name');
    if (!isAssetName(name)) return c.notFound();
    return c.body(docs.assets[name], 200, { 'Content-Type': ASSETS[name] });
  });

  return routes;
}
