import { describe, expect, it } from 'vitest';
import { errorBody, errorType, toLinkResponse, type ErrorCode } from '../../src/api/contract.js';

describe('errorType', () => {
  it.each<[ErrorCode, string]>([
    ['INVALID_BODY', 'https://linkpulse.local/errors/invalid-body'],
    ['INVALID_URL', 'https://linkpulse.local/errors/invalid-url'],
    ['INVALID_ALIAS', 'https://linkpulse.local/errors/invalid-alias'],
    ['ALIAS_TAKEN', 'https://linkpulse.local/errors/alias-taken'],
    ['INTERNAL_ERROR', 'https://linkpulse.local/errors/internal-error'],
  ])('maps %s to %s', (code, uri) => {
    expect(errorType(code)).toBe(uri);
  });
});

describe('errorBody', () => {
  it('builds the error envelope with code, type and message', () => {
    expect(errorBody('ALIAS_TAKEN', 'Alias "x" is not available')).toEqual({
      error: {
        code: 'ALIAS_TAKEN',
        type: 'https://linkpulse.local/errors/alias-taken',
        message: 'Alias "x" is not available',
      },
    });
  });
});

describe('toLinkResponse', () => {
  it('maps a stored link to the contract shape without internal fields', () => {
    const response = toLinkResponse(
      {
        code: 'aZ3kP9q',
        url: 'https://example.com/a',
        isCustom: false,
        createdAt: new Date('2026-12-24T10:15:30.000Z'),
      },
      'http://localhost:3030',
    );

    expect(response).toEqual({
      code: 'aZ3kP9q',
      shortUrl: 'http://localhost:3030/aZ3kP9q',
      url: 'https://example.com/a',
      createdAt: '2026-12-24T10:15:30.000Z',
    });
  });
});
