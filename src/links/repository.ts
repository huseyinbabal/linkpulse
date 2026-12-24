import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { links } from '../db/schema.js';

/** `{ code, url, isCustom, createdAt: Date }`, inferred from the Drizzle schema. */
export type Link = typeof links.$inferSelect;

export type NewLink = Omit<Link, 'createdAt'>;

export interface LinkRepository {
  /** Inserts the link, or returns null if the code is already taken. */
  insertIfAbsent(link: NewLink): Promise<Link | null>;
  /** Exact, case-sensitive lookup. */
  findByCode(code: string): Promise<Link | null>;
}

export function createPgLinkRepository(db: Db): LinkRepository {
  return {
    async insertIfAbsent({ code, url, isCustom }) {
      // The primary key is the only uniqueness check: no read-then-write race.
      const rows = await db
        .insert(links)
        .values({ code, url, isCustom })
        .onConflictDoNothing({ target: links.code })
        .returning();
      return rows[0] ?? null;
    },

    async findByCode(code) {
      const rows = await db.select().from(links).where(eq(links.code, code)).limit(1);
      return rows[0] ?? null;
    },
  };
}
