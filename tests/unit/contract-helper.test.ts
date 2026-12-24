import { describe, expect, it } from 'vitest';
import { documentedResponses, expectToMatchContract } from '../helpers/contract.js';

// Self-test: the contract helper must reject responses that drift from openapi.yaml,
// otherwise passing contract tests would prove nothing.
const json = (body: unknown, status: number, contentType = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': contentType } });

const validLink = {
  code: 'aZ3kP9q',
  shortUrl: 'http://localhost:3030/aZ3kP9q',
  url: 'https://example.com/a',
  createdAt: '2026-12-24T10:15:30.000Z',
};

describe('expectToMatchContract', () => {
  it('accepts a response that matches the contract', async () => {
    await expect(expectToMatchContract(json(validLink, 201), 'createLink')).resolves.toEqual(
      validLink,
    );
  });

  it('accepts a 302 with a Location header and no body', async () => {
    const res = new Response(null, { status: 302, headers: { location: 'https://example.com/a' } });
    await expect(expectToMatchContract(res, 'resolveLink')).resolves.toBeUndefined();
  });

  it('rejects an undocumented status', async () => {
    await expect(expectToMatchContract(json(validLink, 200), 'createLink')).rejects.toThrow(
      /status 200 is not documented/,
    );
  });

  it('rejects a body with an extra field', async () => {
    const res = json({ ...validLink, isCustom: false }, 201);
    await expect(expectToMatchContract(res, 'createLink')).rejects.toThrow(/additional properties/);
  });

  it('rejects a body with a missing field', async () => {
    const withoutShortUrl: Partial<typeof validLink> = { ...validLink };
    delete withoutShortUrl.shortUrl;
    const res = json(withoutShortUrl, 201);
    await expect(expectToMatchContract(res, 'createLink')).rejects.toThrow(/shortUrl/);
  });

  it('rejects an error without a valid type URI', async () => {
    const res = json({ error: { code: 'ALIAS_TAKEN', type: 'about:blank', message: 'x' } }, 409);
    await expect(expectToMatchContract(res, 'createLink')).rejects.toThrow(/type/);
  });

  it('rejects a wrong Content-Type', async () => {
    const res = json(validLink, 201, 'text/plain');
    await expect(expectToMatchContract(res, 'createLink')).rejects.toThrow(/Content-Type/);
  });

  it('rejects a 302 without the required Location header', async () => {
    const res = new Response(null, { status: 302 });
    await expect(expectToMatchContract(res, 'resolveLink')).rejects.toThrow(/Location/);
  });

  it('rejects an unknown operationId', async () => {
    await expect(expectToMatchContract(json({}, 200), 'nope')).rejects.toThrow(/nope/);
  });
});

describe('documentedResponses', () => {
  it('lists every (operationId, status) pair in openapi.yaml', () => {
    expect(documentedResponses()).toEqual(
      expect.arrayContaining([
        { operationId: 'createLink', status: '201' },
        { operationId: 'resolveLink', status: '302' },
        { operationId: 'getHealth', status: '503' },
      ]),
    );
  });
});
