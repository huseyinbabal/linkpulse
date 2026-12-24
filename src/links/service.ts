import type { Link, LinkRepository } from './repository.js';
import type { CreateLinkInput } from './validation.js';

export const MAX_CODE_ATTEMPTS = 5;

export interface LinkDeps {
  repo: LinkRepository;
  generateCode: () => string;
}

export type CreateLinkResult =
  { ok: true; link: Link } | { ok: false; error: 'CODE_SPACE_EXHAUSTED' };

/**
 * Stores the URL under a new random code. Uniqueness is decided by the repository's insert,
 * so a taken code just means another attempt. Repository failures propagate (they are bugs or
 * infrastructure errors, not expected outcomes).
 */
export async function createLink(
  deps: LinkDeps,
  input: CreateLinkInput,
): Promise<CreateLinkResult> {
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
