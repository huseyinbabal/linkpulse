import { Hono } from 'hono';
import { errorBody, toLinkResponse, type Link } from '../api/contract.js';
import { createLink, type LinkDeps } from '../links/service.js';
import { parseCreateLinkBody } from '../links/validation.js';

export interface LinksRouteDeps extends LinkDeps {
  /** Prefix for shortUrl in responses, without a trailing slash. */
  baseUrl: string;
}

export function createLinksRoutes(deps: LinksRouteDeps): Hono {
  const routes = new Hono();

  routes.post('/api/links', async (c) => {
    let raw: unknown;
    try {
      raw = JSON.parse(await c.req.text());
    } catch {
      return c.json(errorBody('INVALID_BODY', 'Request body must be valid JSON'), 400);
    }

    const input = parseCreateLinkBody(raw);
    if (!input.ok) return c.json(errorBody(input.code, input.message), 400);

    try {
      const result = await createLink(deps, input.value);
      if (!result.ok && result.error === 'ALIAS_TAKEN') {
        return c.json(
          errorBody('ALIAS_TAKEN', `Alias "${input.value.alias ?? ''}" is not available`),
          409,
        );
      }
      if (!result.ok) {
        console.error('createLink: no free random code after max attempts');
        return c.json(errorBody('INTERNAL_ERROR', 'Could not create a link, please retry'), 500);
      }
      const body: Link = toLinkResponse(result.link, deps.baseUrl);
      return c.json(body, 201);
    } catch (err) {
      // Details go to the log only, never to the client.
      console.error('createLink failed:', err);
      return c.json(errorBody('INTERNAL_ERROR', 'Could not create a link, please retry'), 500);
    }
  });

  return routes;
}
