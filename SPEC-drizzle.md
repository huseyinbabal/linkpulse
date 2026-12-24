# Spec Delta: Drizzle ORM and drizzle-kit migrations

Status: implemented

Base spec: [SPEC.md](SPEC.md) (LinkPulse V1), together with [SPEC-openapi-contract.md](SPEC-openapi-contract.md) and the implemented [SPEC-testcontainers.md](SPEC-testcontainers.md). Everything not listed here is inherited unchanged.

## Objective

Replace the hand-written SQL data layer with **Drizzle ORM**, and replace `db/schema.sql` with **drizzle-kit migrations**, before custom aliases (#5) are built:

- **Typed queries:** queries are type-checked against one schema definition in TypeScript. Column names and types can't drift from the code that reads them.
- **Real migrations:** schema changes become versioned, committed migration files instead of an idempotent `CREATE TABLE IF NOT EXISTS`. SPEC.md deferred migration tooling "until the schema first changes". This delta brings it in early, while the schema is still one table.
- **No behavior change:** the HTTP API, the contract (`openapi.yaml`), the service layer and the `LinkRepository` interface stay exactly as they are.

## Current Behavior

- **Storage:** PostgreSQL 17 via `pg` (node-postgres), per SPEC.md Tech Stack and Data model.
- **Schema:** `db/schema.sql` holds one `CREATE TABLE IF NOT EXISTS links (...)`. `applySchema(pool)` in `src/db.ts` runs it on every startup and in every integration test pool. There is no migration history.
- **Repository:** `src/links/repository.ts` uses raw parameterized SQL:
  - `INSERT ... ON CONFLICT (code) DO NOTHING RETURNING ...`
  - `SELECT ... WHERE code = $1`

  It maps `is_custom`/`created_at` rows to the domain `Link` by hand.

- **Existing dev database:** it already has `public.links`, created by `db/schema.sql`, with data in it (5 rows on 2026-12-24):

  | Column       | Type          | Constraint                |
  | ------------ | ------------- | ------------------------- |
  | `code`       | `text`        | PK `links_pkey`           |
  | `url`        | `text`        | not null                  |
  | `is_custom`  | `boolean`     | not null, default `false` |
  | `created_at` | `timestamptz` | not null, default `now()` |

## New Behavior

### 1. Schema in TypeScript

`src/db/schema.ts` defines the table with Drizzle's `pg-core`, matching the existing table exactly (names, types, nullability, defaults, primary key):

```ts
export const links = pgTable('links', {
  code: text('code').primaryKey(),
  url: text('url').notNull(),
  isCustom: boolean('is_custom').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
```

`db/schema.sql` and `applySchema()` are **removed**.

### 2. Migrations with drizzle-kit

- `drizzle.config.ts` uses `dialect: 'postgresql'`, `schema: './src/db/schema.ts'` and `out: './drizzle'`.
- `npm run db:generate` (`drizzle-kit generate`) writes SQL migrations plus drizzle-kit's metadata into `drizzle/`. **Both are committed.**
- `runMigrations(db)` calls `migrate()` from `drizzle-orm/node-postgres/migrator`. It runs:
  - on **startup** in `server.ts`, replacing `applySchema`,
  - when the **integration-test pool** is created, against the Testcontainers database.

  Drizzle records applied migrations in `drizzle.__drizzle_migrations`, so a second run is a no-op.

- **`drizzle-kit push` is never used.** It changes a database without a migration file.

### 3. Baseline migration for the existing dev database

The first migration (`0000_*.sql`) creates the table above, but the dev database already has it. Plain `CREATE TABLE "links"` would fail there with `relation "links" already exists`.

- **Decision:** after generating the baseline, edit **only this one** migration to `CREATE TABLE IF NOT EXISTS "links" (...)`, and keep its column definitions exactly as generated.
  - On a fresh database (Testcontainers, a new checkout) it creates the table.
  - On the existing dev database it's a no-op, and Drizzle then records it as applied.
  - No data is touched, nothing is dropped, and no one has to run manual SQL.
- Why this and not the alternatives:
  - Recreating the dev DB would be destructive.
  - Manually inserting into `__drizzle_migrations` would be fragile.
- Every **later** migration is used exactly as drizzle-kit generates it, unless a hand edit is explicitly agreed.

### 4. Repository on Drizzle

- `src/db/client.ts` replaces `src/db.ts`:
  - `createPool(url)` keeps the pool `error` listener added in #2.
  - `createDb(pool)` returns `drizzle(pool, { schema })`.
  - `checkDb(db)` runs `select 1`.
  - `runMigrations(db)`.
- `createPgLinkRepository(db)` keeps the **same `LinkRepository` interface**:
  - `insertIfAbsent` uses `db.insert(links).values(...).onConflictDoNothing({ target: links.code }).returning()`. It returns the row, or `null` when nothing was inserted, so it is still race-free and decided by the primary key.
  - `findByCode` uses `db.select().from(links).where(eq(links.code, code))`. Lookup stays exact and case-sensitive.
  - The domain `Link` type is `typeof links.$inferSelect`, which already has the shape `{ code, url, isCustom, createdAt: Date }`. The hand-written row mapping goes away.
- **No raw SQL strings** remain in `src/links/`.

### 5. Drift check

`npm run db:check` fails when `src/db/schema.ts` changed but no migration was generated for it. It works like `api:check`: it generates against a temporary copy of `drizzle/` and fails if a new migration appears. It is part of `npm run lint`. The exact drizzle-kit invocation is confirmed during implementation, and the check is demonstrated in the PR.

### 6. SPEC.md after this delta ships

These sections are folded into `SPEC.md`:

- **Tech Stack** (Storage: Drizzle ORM on `pg`; drizzle-kit)
- **Data model** (`src/db/schema.ts` + migrations instead of `db/schema.sql`)
- **Commands** (`db:generate`, `db:check`)
- **Project Structure**
- **Code Style** snippet (Drizzle query)
- **Boundaries**
- **Out of Scope:** "Migration tooling" is removed from the list
- **Decisions log**

Then `Status:` here becomes `implemented`.

## Dependencies (new)

| Package              | Kind    | Purpose                                          |
| -------------------- | ------- | ------------------------------------------------ |
| `drizzle-orm` 0.45.x | runtime | Schema, typed queries, migrator (on top of `pg`) |
| `drizzle-kit` 0.31.x | dev     | Generate migrations, drift check                 |

`pg` stays as the driver.

## Project Structure (changes)

```
src/db/schema.ts        → NEW: Drizzle table definitions (source of truth for the DB schema)
src/db/client.ts        → replaces src/db.ts: createPool, createDb, checkDb, runMigrations
drizzle/                → NEW: generated migrations + meta (committed)
drizzle.config.ts       → NEW: drizzle-kit config
db/schema.sql           → REMOVED
src/links/repository.ts → Drizzle queries; LinkRepository interface unchanged
tests/helpers/test-db.ts → createTestDb(): pool + db + runMigrations on the Testcontainers DB
```

## Success Criteria

1. **Fresh database:** a new Testcontainers database gets `links` purely from `drizzle/` migrations. `tests/integration/db.test.ts` checks the columns, types, nullability, defaults and primary key against the table described above.
2. **Existing dev database:**
   - `npm start` against the existing dev DB migrates without error.
   - Afterwards, `\d links` is identical to before.
   - The dev data fingerprint (count + md5 of all rows) is unchanged.
   - `drizzle.__drizzle_migrations` holds exactly the baseline.
   - A second start applies nothing.
3. **Idempotent:** running migrations twice on the same database succeeds and changes nothing.
4. **Same behavior:** the repository tests pass unchanged against the Drizzle implementation, run against both Postgres and the in-memory fake. These cover insert, conflict returning `null`, find, unknown code and case sensitivity. So do all HTTP and contract tests.
5. **No raw SQL in `src/links/`:** `src/links/` contains no SQL string literals, and `db/schema.sql` and `applySchema` are gone.
6. **Drift check:** `npm run db:check` (part of `npm run lint`) fails after a schema change without a migration and passes otherwise. Both are demonstrated in the PR.
7. **Must not change:**
   - the HTTP API and `openapi.yaml`,
   - the service layer and route behavior,
   - the `LinkRepository` interface,
   - `npm run db:up && npm run dev`,
   - `npm test` on Testcontainers (still under 30 s),
   - coverage ≥ 90% on `src/links/**`,
   - `lint`, `typecheck` and `build` passing.

## Boundaries (deltas only)

- **Always:**
  - Change the schema in `src/db/schema.ts`, and commit the generated migration in the same commit.
  - Run `npm run db:check` (via `lint`) before committing.
- **Ask first:**
  - Hand-editing any generated migration (the baseline edit in §3 is the one approved exception).
  - Destructive migrations (dropping or renaming columns or tables).
  - Using Drizzle features beyond schema, select, insert and migrate, such as relations or `drizzle-zod`.
- **Never:**
  - Use `drizzle-kit push`.
  - Edit a migration that has already been applied anywhere (other than the baseline in §3, done before merge).
  - Delete or recreate the dev database or its volume to make migrations work.

## Impact on the existing plan

One new task, **before #5**:

- add the dependencies and `src/db/schema.ts`,
- generate the baseline migration and apply the `IF NOT EXISTS` edit,
- move `src/db.ts` to `src/db/client.ts` and the repository to Drizzle,
- wire migrations into startup and the test helper,
- add `db:check`,
- fold the changes into `SPEC.md`.

About 10 files, most of them small. If the PR gets too large it can split into (a) schema + migrations + startup and (b) repository on Drizzle. Planning (after approval) creates the issue, updates `tasks/plan.md` and adds the dependency to #5.

## Out of Scope (Deferred)

- **Down/rollback migrations:** drizzle-kit generates forward migrations only. Revisit if a rollback is ever needed.
- **`drizzle-zod` / deriving request validation from the DB schema:** Zod stays tied to `openapi.yaml`.
- **Drizzle Studio and the relational query API:** not needed for one table.
- **Running migrations as a separate deploy step:** V1 is local-only, so migrating on startup is enough.

## Open Questions

None. Decisions (2026-12-24):

- Drizzle with drizzle-kit migrations,
- built before #5,
- the baseline migration made `IF NOT EXISTS` so the existing dev DB and its data stay as they are (§3).
