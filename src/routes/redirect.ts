import { Hono } from 'hono';
import type { LinkRepository } from '../links/repository.js';
import { resolveLink } from '../links/service.js';

const page = (title: string, text: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title} · LinkPulse</title>
  </head>
  <body>
    <h1>${title}</h1>
    <p>${text}</p>
    <p><a href="/">Create a short link</a></p>
  </body>
</html>
`;

const NOT_FOUND_HTML = page('Link not found', 'This short link does not exist.');
const ERROR_HTML = page('Something went wrong', 'The link could not be opened. Please retry.');

const PRINTABLE_ASCII = /^[\x21-\x7e]+$/;

/**
 * Location value for a stored URL. ASCII URLs are sent exactly as stored; others are
 * percent-encoded (punycode host) by the URL parser, since header values must be ASCII.
 */
function locationFor(url: string): string {
  return PRINTABLE_ASCII.test(url) ? url : new URL(url).href;
}

/** GET /:code. Register last: it matches any single path segment. */
export function createRedirectRoutes(deps: { repo: LinkRepository }): Hono {
  const routes = new Hono();

  routes.get('/:code', async (c) => {
    try {
      const link = await resolveLink(deps, c.req.param('code'));
      if (!link) return c.html(NOT_FOUND_HTML, 404);
      return c.redirect(locationFor(link.url), 302);
    } catch (err) {
      // Details go to the log only, never to the client.
      console.error('resolveLink failed:', err);
      return c.html(ERROR_HTML, 500);
    }
  });

  return routes;
}
