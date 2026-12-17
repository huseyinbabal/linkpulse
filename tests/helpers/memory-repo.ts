import type { Link, LinkRepository, NewLink } from '../../src/links/repository.js';

/** In-memory LinkRepository with the same contract as the Postgres one. */
export function createMemoryLinkRepository(): LinkRepository {
  const links = new Map<string, Link>();
  return {
    async insertIfAbsent(input: NewLink) {
      if (links.has(input.code)) return null;
      const link: Link = { ...input, createdAt: new Date() };
      links.set(link.code, link);
      return { ...link };
    },
    async findByCode(code: string) {
      const link = links.get(code);
      return link ? { ...link } : null;
    },
  };
}
