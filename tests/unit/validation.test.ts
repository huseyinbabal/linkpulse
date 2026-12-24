import { describe, expect, it } from 'vitest';
import { MAX_URL_LENGTH, parseCreateLinkBody } from '../../src/links/validation.js';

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

  it('rejects unknown fields with INVALID_BODY (alias arrives in #5)', () => {
    const result = parseCreateLinkBody({ url: 'https://example.com', alias: 'launch' });

    expect(result).toMatchObject({ ok: false, code: 'INVALID_BODY' });
  });

  it('gives a human-readable message on failure', () => {
    const result = parseCreateLinkBody({ url: 'ftp://example.com' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/http/);
  });
});
