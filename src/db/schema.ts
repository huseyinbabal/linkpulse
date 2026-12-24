import { boolean, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Source of truth for the database schema. After changing it, run `npm run db:generate` and
 * commit the new migration in drizzle/ in the same commit (`npm run db:check` enforces this).
 */
export const links = pgTable('links', {
  code: text('code').primaryKey(),
  url: text('url').notNull(),
  isCustom: boolean('is_custom').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
