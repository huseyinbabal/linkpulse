import type { Link, LinkRepository } from './repository.js';
import { isReservedWord, type CreateLinkInput } from './validation.js';

export const MAX_CODE_ATTEMPTS = 5;

export interface LinkDeps {
  repo: LinkRepository;
  generateCode: () => string;
}

export type CreateLinkResult =
  { ok: true; link: Link } | { ok: false; error: 'ALIAS_TAKEN' | 'CODE_SPACE_EXHAUSTED' };

/**
 * Stores the URL under the alias, or else under a new random code. Uniqueness is decided by the
 * repository's insert: a taken alias is ALIAS_TAKEN, a taken random code just means another
 * attempt. Repository failures propagate (they are bugs or infrastructure errors, not expected
 * outcomes).
 */
export async function createLink(
  deps: LinkDeps,
  input: CreateLinkInput,
): Promise<CreateLinkResult> {
  if (input.alias !== undefined) {
    if (isReservedWord(input.alias)) return { ok: false, error: 'ALIAS_TAKEN' };
    const link = await deps.repo.insertIfAbsent({
      code: input.alias,
      url: input.url,
      isCustom: true,
    });
    return link ? { ok: true, link } : { ok: false, error: 'ALIAS_TAKEN' };
  }

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const link = await deps.repo.insertIfAbsent({
      code: deps.generateCode(),
      url: input.url,
      isCustom: false,
    });
    if (link) return { ok: true, link };
  }
  return { ok: false, error: 'CODE_SPACE_EXHAUSTED' };
}

// Any stored code (random base62 or alias) fits this; anything else can't exist, so skip the DB.
const POSSIBLE_CODE = /^[A-Za-z0-9_-]{1,32}$/;

/** Exact, case-sensitive lookup. Null when no link has this code. */
export async function resolveLink(
  deps: Pick<LinkDeps, 'repo'>,
  code: string,
): Promise<Link | null> {
  if (!POSSIBLE_CODE.test(code)) return null;
  return deps.repo.findByCode(code);
}
