import { Hono } from 'hono';
import type { Health } from './api/contract.js';
import { createDocsRoutes, type DocsAssets } from './routes/docs.js';
import { createLinksRoutes, type LinksRouteDeps } from './routes/links.js';
import { createRedirectRoutes } from './routes/redirect.js';

export interface AppDeps {
  /** Resolves when the database is reachable; rejects otherwise. */
  checkDb: () => Promise<void>;
  /** Contract and Swagger UI assets for /openapi.yaml and /docs; those routes are off without it. */
  docs?: DocsAssets;
  /** Repository, code generator and base URL for /api/links; the routes are off without it. */
  links?: LinksRouteDeps;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.get('/health', async (c) => {
    try {
      await deps.checkDb();
      const body: Health = { status: 'ok' };
      return c.json(body);
    } catch {
      const body: Health = { status: 'unavailable' };
      return c.json(body, 503);
    }
  });

  if (deps.links) app.route('/', createLinksRoutes(deps.links));
  if (deps.docs) app.route('/', createDocsRoutes(deps.docs));
  // Last: GET /:code matches any single path segment.
  if (deps.links) app.route('/', createRedirectRoutes(deps.links));

  return app;
}
