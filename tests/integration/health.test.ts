import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { expectToMatchContract } from '../helpers/contract.js';

describe('GET /health', () => {
  it('returns 200 ok when the database check succeeds', async () => {
    const app = createApp({ checkDb: async () => {} });

    const res = await app.request('/health');

    expect(res.status).toBe(200);
    expect(await expectToMatchContract(res, 'getHealth')).toEqual({ status: 'ok' });
  });

  it('returns 503 when the database check fails', async () => {
    const app = createApp({
      checkDb: async () => {
        throw new Error('connection refused');
      },
    });

    const res = await app.request('/health');

    expect(res.status).toBe(503);
    expect(await expectToMatchContract(res, 'getHealth')).toEqual({ status: 'unavailable' });
  });
});
