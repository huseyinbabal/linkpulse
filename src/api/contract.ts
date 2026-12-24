// Contract types come from openapi.yaml via `npm run api:types`; never write them by hand.
import type { Link as StoredLink } from '../links/repository.js';
import type { components } from './openapi.gen.js';

type Schemas = components['schemas'];

export type Link = Schemas['Link'];
export type ErrorResponse = Schemas['ErrorResponse'];
export type ErrorCode = Schemas['ErrorCode'];
export type ErrorType = Schemas['ErrorType'];
export type Health = Schemas['Health'];

// Exhaustive over ErrorCode, and every value is checked against the ErrorType enum.
const ERROR_TYPES: Record<ErrorCode, ErrorType> = {
  INVALID_BODY: 'https://linkpulse.local/errors/invalid-body',
  INVALID_URL: 'https://linkpulse.local/errors/invalid-url',
  INVALID_ALIAS: 'https://linkpulse.local/errors/invalid-alias',
  ALIAS_TAKEN: 'https://linkpulse.local/errors/alias-taken',
  INTERNAL_ERROR: 'https://linkpulse.local/errors/internal-error',
};

export function errorType(code: ErrorCode): ErrorType {
  return ERROR_TYPES[code];
}

export function errorBody(code: ErrorCode, message: string): ErrorResponse {
  return { error: { code, type: errorType(code), message } };
}

export function toLinkResponse(link: StoredLink, baseUrl: string): Link {
  return {
    code: link.code,
    shortUrl: `${baseUrl}/${link.code}`,
    url: link.url,
    createdAt: link.createdAt.toISOString(),
  };
}
