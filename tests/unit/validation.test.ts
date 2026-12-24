import { describe, expect, it } from 'vitest';
import {
  ALIAS_MAX_LENGTH,
  ALIAS_MIN_LENGTH,
  MAX_URL_LENGTH,
  parseCreateLinkBody,
  RESERVED_WORDS,
} from '../../src/links/validation.js';

describe('parseCreateLinkBody', () => {
  it.each([
    'https://example.com',
    'http://example.com/a/b?x=1#frag',
    'HTTPS://Example.com/Path',
    'https://localhost:8080/x',
  ])('accepts %s', (url) => {
    expect(parseCreateLinkBody({ url })).toEqual({ ok: true, value: { url } });
  });

  it(`accepts a URL of exactly ${MAX_URL_LENGTH} characters`, () => {
    const url = `https://example.com/${'a'.repeat(MAX_URL_LENGTH - 'https://example.com/'.length)}`;
    expect(url).toHaveLength(MAX_URL_LENGTH);

    expect(parseCreateLinkBody({ url }).ok).toBe(true);
  });

  it(`rejects a URL longer than ${MAX_URL_LENGTH} characters`, () => {
    const url = `https://example.com/${'a'.repeat(MAX_URL_LENGTH)}`;

    expect(parseCreateLinkBody({ url })).toMatchObject({ ok: false, code: 'INVALID_URL' });
  });

  it.each([
    ['missing', {}],
    ['null', { url: null }],
    ['a number', { url: 42 }],
    ['empty', { url: '' }],
    ['relative', { url: '/just/a/path' }],
    ['scheme-less', { url: 'example.com' }],
    ['javascript:', { url: 'javascript:alert(1)' }],
    ['data:', { url: 'data:text/html,<script>alert(1)</script>' }],
    ['ftp:', { url: 'ftp://example.com/file' }],
    ['http: without //', { url: 'http:example.com' }],
    ['without a host', { url: 'https://' }],
    ['with surrounding spaces', { url: ' https://example.com ' }],
  ])('rejects a url that is %s with INVALID_URL', (_label, body) => {
    expect(parseCreateLinkBody(body)).toMatchObject({ ok: false, code: 'INVALID_URL' });
  });

  it.each([
    ['null', null],
    ['an array', [{ url: 'https://example.com' }]],
    ['a string', 'https://example.com'],
    ['a number', 7],
  ])('rejects a body that is %s with INVALID_BODY', (_label, body) => {
    expect(parseCreateLinkBody(body)).toMatchObject({ ok: false, code: 'INVALID_BODY' });
  });

  it('still rejects other unknown fields with INVALID_BODY', () => {
    const result = parseCreateLinkBody({ url: 'https://example.com', alias: 'launch', x: 1 });

    expect(result).toMatchObject({ ok: false, code: 'INVALID_BODY' });
  });

  it('gives a human-readable message on failure', () => {
    const result = parseCreateLinkBody({ url: 'ftp://example.com' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/http/);
  });
});

describe('parseCreateLinkBody: alias', () => {
  const url = 'https://example.com';

  it.each(['launch2027', 'Launch2027', 'abc', 'a_b-C', 'x'.repeat(ALIAS_MAX_LENGTH)])(
    'accepts alias %s unchanged (case kept)',
    (alias) => {
      expect(parseCreateLinkBody({ url, alias })).toEqual({ ok: true, value: { url, alias } });
    },
  );

  it('leaves alias out of the value when it is not sent', () => {
    expect(parseCreateLinkBody({ url })).toEqual({ ok: true, value: { url } });
  });

  it.each([
    ['too short', 'ab'],
    ['too long', 'x'.repeat(ALIAS_MAX_LENGTH + 1)],
    ['a forbidden character', 'a!'],
    ['a slash', 'a/b'],
    ['a dot (not reserved)', 'my.link'],
    ['whitespace', 'my link'],
    ['empty', ''],
  ])('rejects an alias with %s as INVALID_ALIAS', (_label, alias) => {
    expect(parseCreateLinkBody({ url, alias })).toMatchObject({ ok: false, code: 'INVALID_ALIAS' });
  });

  it.each([123, null, true, ['launch'], { a: 1 }])('rejects a non-string alias %j', (alias) => {
    expect(parseCreateLinkBody({ url, alias })).toMatchObject({ ok: false, code: 'INVALID_ALIAS' });
  });

  it(`explains the ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} character rule in the message`, () => {
    const result = parseCreateLinkBody({ url, alias: 'a!' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(`${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH}`);
  });

  it('checks the URL before the alias', () => {
    expect(parseCreateLinkBody({ url: 'ftp://x', alias: 'a!' })).toMatchObject({
      code: 'INVALID_URL',
    });
  });

  it.each([...RESERVED_WORDS])(
    'lets reserved word %s through, so the service answers ALIAS_TAKEN rather than INVALID_ALIAS',
    (alias) => {
      expect(parseCreateLinkBody({ url, alias })).toEqual({ ok: true, value: { url, alias } });
    },
  );
});
