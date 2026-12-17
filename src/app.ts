import { Hono } from 'hono';

export interface AppDeps {
  /** Resolves when the database is reachable; rejects otherwise. */
  checkDb: () => Promise<void>;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.get('/health', async (c) => {
    try {
      await deps.checkDb();
      return c.json({ status: 'ok' });
    } catch {
      return c.json({ status: 'unavailable' }, 503);
    }
  });

  return app;
}
