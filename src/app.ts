import { Hono } from 'hono';
import type { Health } from './api/contract.js';

export interface AppDeps {
  /** Resolves when the database is reachable; rejects otherwise. */
  checkDb: () => Promise<void>;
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

  return app;
}
