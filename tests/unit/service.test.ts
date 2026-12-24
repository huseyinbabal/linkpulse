import { describe, expect, it } from 'vitest';
import { createLink, MAX_CODE_ATTEMPTS, resolveLink } from '../../src/links/service.js';
import { RESERVED_WORDS } from '../../src/links/validation.js';
import { createMemoryLinkRepository } from '../helpers/memory-repo.js';

const sequence = (...codes: string[]) => {
  let i = 0;
  return () => codes[Math.min(i++, codes.length - 1)] ?? 'unused';
};

describe('createLink', () => {
  it('stores the URL under a generated code', async () => {
    const repo = createMemoryLinkRepository();

    const result = await createLink(
      { repo, generateCode: () => 'abc1234' },
      { url: 'https://a.example' },
    );

    expect(result).toMatchObject({
      ok: true,
      link: { code: 'abc1234', url: 'https://a.example', isCustom: false },
    });
    expect(await repo.findByCode('abc1234')).toMatchObject({ url: 'https://a.example' });
  });

  it('retries with a new code when the generated one is taken', async () => {
    const repo = createMemoryLinkRepository();
    await repo.insertIfAbsent({ code: 'taken00', url: 'https://old.example', isCustom: false });

    const result = await createLink(
      { repo, generateCode: sequence('taken00', 'fresh00') },
      { url: 'https://new.example' },
    );

    expect(result).toMatchObject({ ok: true, link: { code: 'fresh00' } });
    expect((await repo.findByCode('taken00'))?.url).toBe('https://old.example');
  });

  it(`gives up after ${MAX_CODE_ATTEMPTS} colliding attempts`, async () => {
    const repo = createMemoryLinkRepository();
    await repo.insertIfAbsent({ code: 'always0', url: 'https://old.example', isCustom: false });
    let calls = 0;

    const result = await createLink(
      {
        repo,
        generateCode: () => {
          calls++;
          return 'always0';
        },
      },
      { url: 'https://new.example' },
    );

    expect(MAX_CODE_ATTEMPTS).toBe(5);
    expect(result).toEqual({ ok: false, error: 'CODE_SPACE_EXHAUSTED' });
    expect(calls).toBe(MAX_CODE_ATTEMPTS);
  });

  it('creates a new code for a URL that was shortened before', async () => {
    const repo = createMemoryLinkRepository();
    const deps = { repo, generateCode: sequence('first00', 'second0') };

    const first = await createLink(deps, { url: 'https://same.example' });
    const second = await createLink(deps, { url: 'https://same.example' });

    expect(first.ok && second.ok && first.link.code !== second.link.code).toBe(true);
  });
});

const noGenerator = () => {
  throw new Error('generateCode must not be called for an alias');
};

describe('createLink with an alias', () => {
  it('stores the link under the alias, marked custom, without generating a code', async () => {
    const repo = createMemoryLinkRepository();

    const result = await createLink(
      { repo, generateCode: noGenerator },
      { url: 'https://a.example', alias: 'launch2027' },
    );

    expect(result).toMatchObject({
      ok: true,
      link: { code: 'launch2027', url: 'https://a.example', isCustom: true },
    });
  });

  it('returns ALIAS_TAKEN and keeps the existing link when the alias is in use', async () => {
    const repo = createMemoryLinkRepository();
    await repo.insertIfAbsent({ code: 'launch2027', url: 'https://old.example', isCustom: true });

    const result = await createLink(
      { repo, generateCode: noGenerator },
      { url: 'https://new.example', alias: 'launch2027' },
    );

    expect(result).toEqual({ ok: false, error: 'ALIAS_TAKEN' });
    expect((await repo.findByCode('launch2027'))?.url).toBe('https://old.example');
  });

  it('returns ALIAS_TAKEN when the alias equals an existing random code', async () => {
    const repo = createMemoryLinkRepository();
    await repo.insertIfAbsent({ code: 'abc1234', url: 'https://old.example', isCustom: false });

    const result = await createLink(
      { repo, generateCode: noGenerator },
      { url: 'https://new.example', alias: 'abc1234' },
    );

    expect(result).toEqual({ ok: false, error: 'ALIAS_TAKEN' });
  });

  it('treats aliases case-sensitively', async () => {
    const repo = createMemoryLinkRepository();
    const deps = { repo, generateCode: noGenerator };
    await createLink(deps, { url: 'https://lower.example', alias: 'launch2027' });

    const result = await createLink(deps, { url: 'https://upper.example', alias: 'Launch2027' });

    expect(result).toMatchObject({ ok: true, link: { code: 'Launch2027' } });
  });

  it.each([...RESERVED_WORDS])(
    'returns ALIAS_TAKEN for reserved word %s without touching the repository',
    async (alias) => {
      const repo = createMemoryLinkRepository();
      repo.insertIfAbsent = async () => {
        throw new Error('should not be called');
      };

      const result = await createLink(
        { repo, generateCode: noGenerator },
        { url: 'https://a.example', alias },
      );

      expect(result).toEqual({ ok: false, error: 'ALIAS_TAKEN' });
    },
  );
});

describe('resolveLink', () => {
  it('returns the stored link for a known code', async () => {
    const repo = createMemoryLinkRepository();
    await repo.insertIfAbsent({ code: 'abc1234', url: 'https://a.example', isCustom: false });

    expect(await resolveLink({ repo }, 'abc1234')).toMatchObject({ url: 'https://a.example' });
  });

  it('returns null for an unknown code', async () => {
    expect(await resolveLink({ repo: createMemoryLinkRepository() }, 'missing')).toBeNull();
  });

  it('is case-sensitive', async () => {
    const repo = createMemoryLinkRepository();
    await repo.insertIfAbsent({ code: 'AbC1234', url: 'https://a.example', isCustom: false });

    expect(await resolveLink({ repo }, 'abc1234')).toBeNull();
  });

  it.each(['', 'a'.repeat(33), 'has space', 'dot.ted', 'ü-code'])(
    'returns null for %j without querying the repository',
    async (code) => {
      const repo = createMemoryLinkRepository();
      repo.findByCode = async () => {
        throw new Error('should not be called');
      };

      expect(await resolveLink({ repo }, code)).toBeNull();
    },
  );
});
