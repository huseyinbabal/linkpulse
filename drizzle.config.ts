import { defineConfig } from 'drizzle-kit';

// Only `drizzle-kit generate` / `check` are used (offline). Never `drizzle-kit push`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
