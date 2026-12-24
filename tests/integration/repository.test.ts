import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/db/client.js';
import { createPgLinkRepository, type LinkRepository } from '../../src/links/repository.js';
import { createMemoryLinkRepository } from '../helpers/memory-repo.js';
import { createTestDb, truncateLinks } from '../helpers/test-db.js';

let pool: pg.Pool;
let db: Db;
beforeAll(async () => {
  ({ pool, db } = await createTestDb());
});
afterAll(() => pool.end());

// The same contract runs against Postgres and the in-memory fake used by unit tests,
// so the fake can't drift from the real behavior.
const implementations: [string, () => Promise<LinkRepository>][] = [
  [
    'postgres',
    async () => {
      await truncateLinks(pool);
      return createPgLinkRepository(db);
    },
  ],
  ['memory', async () => createMemoryLinkRepository()],
];

describe.each(implementations)('LinkRepository (%s)', (_name, makeRepo) => {
  let repo: LinkRepository;
  beforeEach(async () => {
    repo = await makeRepo();
  });

  it('inserts a new link and returns the stored row', async () => {
    const before = Date.now();

    const link = await repo.insertIfAbsent({
      code: 'abc1234',
      url: 'https://example.com/a',
      isCustom: false,
    });

    expect(link).toMatchObject({ code: 'abc1234', url: 'https://example.com/a', isCustom: false });
    expect(link?.createdAt).toBeInstanceOf(Date);
    expect(link?.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('returns null and keeps the original when the code is already taken', async () => {
    await repo.insertIfAbsent({ code: 'taken01', url: 'https://first.example', isCustom: true });

    const second = await repo.insertIfAbsent({
      code: 'taken01',
      url: 'https://second.example',
      isCustom: false,
    });

    expect(second).toBeNull();
    expect((await repo.findByCode('taken01'))?.url).toBe('https://first.example');
  });

  it('finds a link by its code', async () => {
    await repo.insertIfAbsent({ code: 'launch', url: 'https://example.com/l', isCustom: true });

    const found = await repo.findByCode('launch');

    expect(found).toMatchObject({ code: 'launch', url: 'https://example.com/l', isCustom: true });
  });

  it('returns null for an unknown code', async () => {
    expect(await repo.findByCode('missing')).toBeNull();
  });

  it('treats codes as case-sensitive', async () => {
    await repo.insertIfAbsent({ code: 'Launch', url: 'https://upper.example', isCustom: true });

    expect(await repo.findByCode('launch')).toBeNull();
    const lower = await repo.insertIfAbsent({
      code: 'launch',
      url: 'https://lower.example',
      isCustom: true,
    });
    expect(lower?.url).toBe('https://lower.example');
  });
});
