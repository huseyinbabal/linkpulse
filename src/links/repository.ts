import type pg from 'pg';

export interface Link {
  code: string;
  url: string;
  isCustom: boolean;
  createdAt: Date;
}

export type NewLink = Omit<Link, 'createdAt'>;

export interface LinkRepository {
  /** Inserts the link, or returns null if the code is already taken. */
  insertIfAbsent(link: NewLink): Promise<Link | null>;
  /** Exact, case-sensitive lookup. */
  findByCode(code: string): Promise<Link | null>;
}

interface LinkRow {
  code: string;
  url: string;
  is_custom: boolean;
  created_at: Date;
}

function toLink(row: LinkRow): Link {
  return { code: row.code, url: row.url, isCustom: row.is_custom, createdAt: row.created_at };
}

export function createPgLinkRepository(pool: pg.Pool): LinkRepository {
  return {
    async insertIfAbsent({ code, url, isCustom }) {
      // The primary key is the only uniqueness check: no read-then-write race.
      const { rows } = await pool.query<LinkRow>(
        `INSERT INTO links (code, url, is_custom) VALUES ($1, $2, $3)
         ON CONFLICT (code) DO NOTHING
         RETURNING code, url, is_custom, created_at`,
        [code, url, isCustom],
      );
      return rows[0] ? toLink(rows[0]) : null;
    },

    async findByCode(code) {
      const { rows } = await pool.query<LinkRow>(
        'SELECT code, url, is_custom, created_at FROM links WHERE code = $1',
        [code],
      );
      return rows[0] ? toLink(rows[0]) : null;
    },
  };
}
