import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { LinkRepository } from '../../src/links/repository.js';
import { documentedResponses, expectToMatchContract } from '../helpers/contract.js';
import { createMemoryLinkRepository } from '../helpers/memory-repo.js';

function linksApp(
  repo: LinkRepository = createMemoryLinkRepository(),
  generateCode = () => 'abc1234',
) {
  return createApp({
    checkDb: async () => {},
    links: { repo, generateCode, baseUrl: 'http://lp.test' },
  });
}

function postLink(app: ReturnType<typeof createApp>, body: unknown) {
  return app.request('/api/links', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * Every (operationId, status) pair documented in openapi.yaml must be exercised here,
 * or be listed in PENDING until the task that builds it lands. Empty since #5: every documented
 * response is exercised.
 */
const PENDING = new Set<string>();

interface Case {
  operationId: string;
  status: string;
  request: () => Response | Promise<Response>;
}

async function repoWith(code: string, url: string): Promise<LinkRepository> {
  const repo = createMemoryLinkRepository();
  await repo.insertIfAbsent({ code, url, isCustom: false });
  return repo;
}

const CASES: Case[] = [
  {
    operationId: 'resolveLink',
    status: '302',
    request: async () =>
      linksApp(await repoWith('abc1234', 'https://example.com')).request('/abc1234'),
  },
  {
    operationId: 'resolveLink',
    status: '404',
    request: () => linksApp().request('/missing'),
  },
  {
    operationId: 'resolveLink',
    status: '500',
    request: () =>
      linksApp({
        insertIfAbsent: async () => null,
        findByCode: async () => {
          throw new Error('db down');
        },
      }).request('/abc1234'),
  },
  {
    operationId: 'createLink',
    status: '201',
    request: () => postLink(linksApp(), { url: 'https://example.com' }),
  },
  {
    operationId: 'createLink',
    status: '400',
    request: () => postLink(linksApp(), { url: 'javascript:alert(1)' }),
  },
  {
    operationId: 'createLink',
    status: '409',
    request: () => postLink(linksApp(), { url: 'https://example.com', alias: 'api' }),
  },
  {
    operationId: 'createLink',
    status: '500',
    request: () =>
      postLink(
        linksApp({
          insertIfAbsent: async () => {
            throw new Error('db down');
          },
          findByCode: async () => null,
        }),
        { url: 'https://example.com' },
      ),
  },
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
