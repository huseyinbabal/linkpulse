import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { documentedResponses, expectToMatchContract } from '../helpers/contract.js';

/**
 * Every (operationId, status) pair documented in openapi.yaml must be exercised here,
 * or be listed in PENDING until the task that builds it lands. PENDING must be empty for V1.
 */
const PENDING = new Set([
  'createLink 201', // #3
  'createLink 400', // #3
  'createLink 500', // #3
  'resolveLink 302', // #4
  'resolveLink 404', // #4
  'createLink 409', // #5
]);

interface Case {
  operationId: string;
  status: string;
  request: () => Promise<Response>;
}

const CASES: Case[] = [
  {
    operationId: 'getHealth',
    status: '200',
    request: async () => createApp({ checkDb: async () => {} }).request('/health'),
  },
  {
    operationId: 'getHealth',
    status: '503',
    request: async () =>
      createApp({
        checkDb: async () => {
          throw new Error('down');
        },
      }).request('/health'),
  },
];

const key = (operationId: string, status: string) => `${operationId} ${status}`;

describe('contract coverage', () => {
  const documented = documentedResponses().map((r) => key(r.operationId, r.status));
  const covered = CASES.map((c) => key(c.operationId, c.status));

  it('exercises every documented response or lists it as pending', () => {
    const missing = documented.filter((k) => !covered.includes(k) && !PENDING.has(k));
    expect(missing).toEqual([]);
  });

  it('has no stale entries (covered, pending or undocumented)', () => {
    expect(covered.filter((k) => !documented.includes(k))).toEqual([]);
    expect([...PENDING].filter((k) => !documented.includes(k))).toEqual([]);
    expect([...PENDING].filter((k) => covered.includes(k))).toEqual([]);
  });

  it.each(CASES)('$operationId $status matches the contract', async (c) => {
    const res = await c.request();

    expect(String(res.status)).toBe(c.status);
    await expectToMatchContract(res, c.operationId);
  });
});
