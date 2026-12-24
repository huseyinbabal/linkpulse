import { z } from 'zod';

/** Must equal CreateLinkRequest.url.maxLength in openapi.yaml (tests/unit/contract-sync.test.ts). */
export const MAX_URL_LENGTH = 2048;

// Same prefix rule as the contract's url pattern: an explicit http(s)://, so forms such as
// "http:example.com" that the URL parser would accept are rejected.
const HTTP_URL_PREFIX = /^https?:\/\//i;

function isHttpUrl(value: string): boolean {
  // Raw whitespace isn't valid in a URL; the parser would silently trim or encode it.
  if (!HTTP_URL_PREFIX.test(value) || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

const urlSchema = z.string().max(MAX_URL_LENGTH).refine(isHttpUrl);

// Unknown fields are rejected, matching additionalProperties: false in the contract.
// `alias` is added in #5.
const bodySchema = z.object({ url: z.unknown() }).strict();

export interface CreateLinkInput {
  url: string;
}

export type ParseResult =
  | { ok: true; value: CreateLinkInput }
  | { ok: false; code: 'INVALID_BODY' | 'INVALID_URL'; message: string };

export function parseCreateLinkBody(raw: unknown): ParseResult {
  const body = bodySchema.safeParse(raw);
  if (!body.success) {
    return {
      ok: false,
      code: 'INVALID_BODY',
      message: 'Request body must be a JSON object with a "url" field and no other fields',
    };
  }

  const url = urlSchema.safeParse(body.data.url);
  if (!url.success) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: `url must be an absolute http(s) URL of at most ${MAX_URL_LENGTH} characters`,
    };
  }

  return { ok: true, value: { url: url.data } };
}
