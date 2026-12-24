import { z } from 'zod';

// These must equal CreateLinkRequest in openapi.yaml (tests/unit/contract-sync.test.ts).
export const MAX_URL_LENGTH = 2048;
export const ALIAS_MIN_LENGTH = 3;
export const ALIAS_MAX_LENGTH = 32;
export const ALIAS_PATTERN = /^[A-Za-z0-9_-]+$/;
/** Paths the app serves itself, so they can never be aliases (409 ALIAS_TAKEN). Case-sensitive. */
export const RESERVED_WORDS: ReadonlySet<string> = new Set([
  'api',
  'health',
  'static',
  'docs',
  'openapi.yaml',
  'favicon.ico',
  'robots.txt',
]);

export function isReservedWord(alias: string): boolean {
  return RESERVED_WORDS.has(alias);
}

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

const aliasSchema = z
  .string()
  .min(ALIAS_MIN_LENGTH)
  .max(ALIAS_MAX_LENGTH)
  .regex(ALIAS_PATTERN)
  // Reserved words skip the format check: several contain a dot, and the contract says a
  // reserved word is "not available" (409), not malformed (400). The service rejects them.
  .or(z.string().refine(isReservedWord));

// Unknown fields are rejected, matching additionalProperties: false in the contract.
const bodySchema = z.object({ url: z.unknown(), alias: z.unknown() }).strict();

export interface CreateLinkInput {
  url: string;
  /** Format-checked custom code; may still be a reserved word (the service rejects those). */
  alias?: string;
}

export type ParseResult =
  | { ok: true; value: CreateLinkInput }
  | { ok: false; code: 'INVALID_BODY' | 'INVALID_URL' | 'INVALID_ALIAS'; message: string };

export function parseCreateLinkBody(raw: unknown): ParseResult {
  const body = bodySchema.safeParse(raw);
  if (!body.success) {
    return {
      ok: false,
      code: 'INVALID_BODY',
      message:
        'Request body must be a JSON object with a "url" field, an optional "alias", and no other fields',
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

  if (body.data.alias === undefined) return { ok: true, value: { url: url.data } };

  const alias = aliasSchema.safeParse(body.data.alias);
  if (!alias.success) {
    return {
      ok: false,
      code: 'INVALID_ALIAS',
      message: `alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters of A-Z, a-z, 0-9, "_" or "-"`,
    };
  }

  return { ok: true, value: { url: url.data, alias: alias.data } };
}
