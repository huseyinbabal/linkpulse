# Spec: LinkPulse — V1

Status: approved

## Objective

LinkPulse is a URL shortener. V1 does one thing: **turn a long URL into a short link that works**.

- **Users:** anyone who can reach the service. V1 runs **locally only** and has no accounts or authentication.
- **Interfaces:** a JSON REST API, plus one minimal HTML page with a form that calls the same API.
- **Why V1 includes redirect:** a short link that doesn't resolve is useless. "Creating a short link" is not done until visiting it reaches the original URL.

### User stories

1. As a visitor, I paste a long URL into the web form and get back a short URL I can copy.
2. As an API client, I `POST` a long URL and receive a short code and a full short URL.
3. As an API client, I can ask for a custom alias (e.g. `launch2027`) instead of a random code.
4. As anyone, when I open a short URL, I am redirected to the original long URL.

### API contract

**`POST /api/links`** creates a short link.

Request body:

```json
{ "url": "https://example.com/some/very/long/path?x=1", "alias": "launch2027" }
```

- `url` (required): absolute URL, scheme `http` or `https`, at most 2048 characters.
- `alias` (optional): 3–32 characters, `[A-Za-z0-9_-]`, **case-sensitive** (`Launch` ≠ `launch`), and not a reserved word (see below).

Responses:

| Status            | When                                                 | Body                                                                                                                 |
| ----------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `201 Created`     | Link created                                         | `{ "code": "aZ3kP9q", "shortUrl": "http://localhost:3030/aZ3kP9q", "url": "<original>", "createdAt": "<ISO-8601>" }` |
| `400 Bad Request` | Invalid JSON, missing/invalid `url`, invalid `alias` | `{ "error": { "code": "INVALID_URL" \| "INVALID_ALIAS" \| "INVALID_BODY", "message": "..." } }`                      |
| `409 Conflict`    | `alias` already taken or reserved                    | `{ "error": { "code": "ALIAS_TAKEN", "message": "..." } }`                                                           |

- Every `POST` without an alias creates a **new** code, even for a URL seen before (no deduplication in V1).
- Random codes: 7 characters from base62 (`[0-9A-Za-z]`) using `crypto.randomInt`. Uniqueness is enforced by the primary key. If an insert hits a conflict, generate a new code and retry, up to 5 times, then return `500`.

**`GET /:code`** redirects.

- Known code → `302 Found` with `Location: <original url>`. (302 rather than 301 so browsers don't cache redirects permanently, which would hide clicks from V2 analytics.)
- Unknown code → `404` with a plain HTML "Link not found" page.

**`GET /`** serves the web form (static HTML + a small vanilla JS script, no frontend framework). It shows the short URL, or the API's error message, inline.

**Reserved words** (cannot be aliases, because they collide with routes): `api`, `health`, `static`, `favicon.ico`, `robots.txt`.

**`GET /health`** → `200 { "status": "ok" }` once the database is reachable.

### Configuration (environment variables)

| Variable       | Default                                                    | Purpose                            |
| -------------- | ---------------------------------------------------------- | ---------------------------------- |
| `PORT`         | `3030`                                                     | HTTP port                          |
| `BASE_URL`     | `http://localhost:${PORT}`                                 | Prefix for `shortUrl` in responses |
| `DATABASE_URL` | `postgres://linkpulse:linkpulse@localhost:55433/linkpulse` | App database                       |

`.env.example` documents these variables. `.env` is git-ignored.

## Tech Stack

- **Runtime:** Node.js 26 LTS, TypeScript 5.x (`strict: true`), ES modules
- **HTTP:** Hono 4.x with `@hono/node-server`
- **Validation:** Zod 3.x
- **Storage:** PostgreSQL 17, run locally with Docker Compose; Drizzle ORM 0.45 (`drizzle-orm`) on the `pg` (node-postgres) driver; drizzle-kit 0.31 generates migrations
- **Testing:** Vitest (projects `unit` and `integration`); HTTP tests use Hono's `app.request()` (no real port); integration tests run against a Testcontainers Postgres (`@testcontainers/postgresql`)
- **Lint/format:** ESLint (typescript-eslint) + Prettier
- **Package manager:** npm

### Data model

```ts
// src/db/schema.ts: the source of truth for the database schema
export const links = pgTable('links', {
  code: text('code').primaryKey(), // random code or custom alias (case-sensitive)
  url: text('url').notNull(),
  isCustom: boolean('is_custom').notNull().default(false), // true if alias was user-provided
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
```

- **Migrations:** `npm run db:generate` (drizzle-kit) writes SQL migrations plus metadata to `drizzle/`, committed with the schema change. `runMigrations()` applies pending ones on startup and in tests; Drizzle records them in `drizzle.__drizzle_migrations`. `npm run db:check` (part of `lint`) fails if `src/db/schema.ts` changed without a migration. `drizzle-kit push` is never used.
- **Baseline:** `drizzle/0000_baseline.sql` is the only hand-edited migration (`CREATE TABLE IF NOT EXISTS`), so a database created by the pre-Drizzle `db/schema.sql` adopts it without changes or data loss.
- **Inserts** use `insert(links).values(...).onConflictDoNothing({ target: links.code }).returning()`. No row returned means the code is taken; the primary key decides, with no race between "check" and "insert". The domain `Link` type is `typeof links.$inferSelect`.

### Local database

`docker-compose.yml` runs one `postgres:17` service:

- Starts with `name: linkpulse`, so the project name, volume and container names don't collide with other local Compose projects.
- Binds to host `127.0.0.1:55433`, so it doesn't clash with other local Postgres containers (5432–5434 are taken on the dev machine).
- Has a named volume `linkpulse_pgdata`.
- Is for development only. Tests never use it; they start their own Postgres with Testcontainers.

## Commands

```
DB up:      npm run db:up        # docker compose up -d --wait
DB down:    npm run db:down      # docker compose down (keeps the volume)
Install:    npm install
Dev:        npm run dev          # tsx watch src/server.ts
Build:      npm run build        # tsc -p tsconfig.build.json → dist/
Start:      npm start            # node dist/server.js
Test:       npm test             # vitest run (needs Docker; starts its own Postgres, no db:up)
Unit only:  npm run test:unit    # vitest run --project unit (no DB, no Docker)
Test watch: npm run test:watch   # vitest
Coverage:   npm run test:coverage
Lint:       npm run lint         # eslint, prettier --check, redocly lint, api:check, db:check
DB migrate: npm run db:generate  # drizzle-kit generate → new migration in drizzle/ (after editing src/db/schema.ts)
DB check:   npm run db:check     # fails if src/db/schema.ts changed without a migration (offline)
Format:     npm run format       # prettier --write .
Typecheck:  npm run typecheck    # tsc --noEmit
```

## Project Structure

```
src/
  server.ts            → Entry point: reads config, creates the pg Pool + Drizzle db, runs migrations, starts HTTP server
  app.ts               → createApp(deps): builds the Hono app (routes wired here; no I/O at import)
  config.ts            → Env parsing with defaults
  db/
    schema.ts          → Drizzle table definitions (source of truth for the DB schema)
    client.ts          → createPool(url), createDb(pool), checkDb(db), runMigrations(db)
  routes/
    links.ts           → POST /api/links
    redirect.ts        → GET /:code
    web.ts             → GET / and /static/{app.js,app.css} (allowlist, CSP default-src 'self')
  links/
    service.ts         → createLink / resolveLink (business rules, no HTTP or SQL)
    validation.ts      → Zod schemas for url and alias, reserved words
    code-generator.ts  → Random base62 code generation
    repository.ts      → LinkRepository interface + Drizzle implementation
drizzle/               → Generated migrations + meta (committed; never edit an applied one)
drizzle.config.ts      → drizzle-kit config
public/
  index.html           → Web form
  app.js               → Form submit → fetch('/api/links'); shows shortUrl or error.message (textContent only)
  app.css              → Styles (light/dark, WCAG AA contrast)
tests/
  unit/                → service (with an in-memory fake repo), validation, code-generator
  integration/         → HTTP + Postgres repository tests (Testcontainers Postgres)
  setup/               → Vitest globalSetup: one postgres:17 container per run
  helpers/             → test DB setup/truncate, in-memory repo
docker-compose.yml
.env.example
```

## Code Style

- TypeScript `strict`, no `any`; ES modules with `.js` import suffixes for Node.
- Files `kebab-case.ts`; functions/variables `camelCase`; types `PascalCase`; constants `UPPER_SNAKE_CASE`.
- Business logic in `links/service.ts` stays free of HTTP and SQL. Routes translate HTTP ↔ service, and the repository translates service ↔ database (Drizzle queries; no SQL strings in `src/links/`).
- Dependencies are passed in (`createApp({ repo, generateCode, baseUrl })`) so tests can inject fakes. No module-level singletons; only `server.ts` creates the `Pool` and Drizzle `db`.
- Expected failures are returned as typed results, not thrown. Throwing is for bugs and infrastructure errors.
- Prettier defaults with `singleQuote: true`, `printWidth: 100`.

```ts
// src/links/service.ts
export type CreateLinkResult =
  { ok: true; link: Link } | { ok: false; error: 'ALIAS_TAKEN' | 'CODE_SPACE_EXHAUSTED' };

export async function createLink(
  deps: LinkDeps,
  input: CreateLinkInput,
): Promise<CreateLinkResult> {
  if (input.alias) {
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
```

## Testing Strategy

- **Framework:** Vitest. Write tests first (red → green → refactor).
- **Unit (`tests/unit/`, no DB):** URL validation (schemes, length, malformed input, `javascript:`/`data:`/`ftp:` rejected), alias validation (length, charset, reserved words, case-sensitivity), code generator (length 7, base62 only), service with an in-memory fake repo (alias taken, collision retry with an injected generator, exhaustion after 5 attempts).
- **Integration (`tests/integration/`, Testcontainers Postgres):** one `postgres:17` container per test run, started by `tests/setup/postgres.ts` on a random host port; tests get its URL via Vitest `inject('databaseUrl')`. Covers the repository (insert, conflict returns null, find, case-sensitive lookup), and HTTP tests via `createApp()` + `app.request()` covering every status code in the API contract, the create → redirect round trip, the `Location` header and the 404 page. Each test file applies the schema and `TRUNCATE links` before each test. Integration files run serially (`fileParallelism: false`) because they share one container. If Docker is unavailable the run fails fast with an actionable message.
- **Web form:** one manual check in the browser (create a link, click it, get redirected). No browser automation in V1.
- **Coverage:** ≥ 90% lines on `src/links/**`; the whole suite, including container start, runs in < 30 s (about 4–5 s measured on the dev machine).
- `npm test`, `npm run lint` and `npm run typecheck` must all pass before every commit.

## Boundaries

- **Always:**
  - Validate and normalize input at the API boundary (Zod); store only `http`/`https` URLs.
  - Query through Drizzle (parameterized); any raw SQL uses Drizzle's `sql` template or `$1` parameters, never string concatenation.
  - Change the schema in `src/db/schema.ts` and commit the generated migration in the same commit; `npm run db:check` (via `lint`) before committing.
  - Write or update tests together with every behavior change.
  - Run test, lint and typecheck before committing.
  - Keep `SPEC.md` in sync when a decision changes.
- **Ask first:**
  - Adding any dependency beyond those listed in Tech Stack (dev tooling such as `tsx`, `@vitest/coverage-v8` and ESLint plugins is pre-approved).
  - Changing the API contract (paths, status codes, response shape) or the DB schema.
  - Hand-editing a generated migration (the baseline is the one approved exception), or any destructive migration (dropping or renaming columns or tables).
  - Using Drizzle features beyond schema, select, insert and migrate (relations, `drizzle-zod`, ...).
  - Switching storage engine or framework.
  - Adding anything listed under Out of Scope.
- **Never:**
  - Commit secrets, `.env` files or real credentials (the local-only `linkpulse/linkpulse` Compose password in `.env.example` is fine).
  - Run `docker compose down -v` or otherwise delete the database volume without asking.
  - Connect tests to the Compose database or any fixed host/port; they use the Testcontainers database only, because they truncate tables.
  - Disable Ryuk or keep test containers running after the run.
  - Use `drizzle-kit push`, edit a migration that has already been applied anywhere, or delete or recreate the dev database to make migrations work.
  - Redirect to non-`http(s)` URLs.
  - Remove or skip failing tests to make the suite pass.
  - Use `Math.random()` for code generation.

## Success Criteria

1. `POST /api/links` with a valid `https` URL returns `201` with a 7-character base62 `code` and `shortUrl = BASE_URL + "/" + code`.
2. `GET /<code>` for that code returns `302` with `Location` equal to the original URL.
3. `POST` with `alias: "launch2027"` returns `201` with `code: "launch2027"`. A second `POST` with the same alias returns `409 ALIAS_TAKEN`. `alias: "Launch2027"` succeeds as a separate link.
4. Alias `api` (or any reserved word) returns `409 ALIAS_TAKEN`. Alias `a!` or one of 33 characters returns `400 INVALID_ALIAS`.
5. `url` missing, not absolute, non-`http(s)` (e.g. `javascript:alert(1)`), or over 2048 chars returns `400 INVALID_URL`.
6. `GET /doesnotexist` returns `404`.
7. Posting the same URL twice without an alias gives two different codes.
8. Links survive a restart of the app server and of the Postgres container (`db:down` then `db:up`).
9. From a clean checkout, `npm run db:up && npm install && npm run dev` gives a working app at `http://localhost:3030/`: submitting the form shows a clickable short URL, and an invalid input shows the API's error message.
10. `npm test`, `npm run lint`, `npm run typecheck` and `npm run build` all succeed, with ≥ 90% line coverage on `src/links/**`.

## Out of Scope (Deferred)

- **Click analytics / "pulse" stats.** This is the product's namesake, but it is a separate capability. V2.
- **User accounts and authentication / API keys.** V1 is anonymous.
- **Link expiration.** Not selected for V1.
- **Deduplicating identical URLs.** Not selected for V1.
- **Editing or deleting links.** Needs ownership, which needs accounts.
- **Rate limiting and abuse/malware URL checks.** Not needed while V1 is local-only; required before any public deploy.
- **Public deployment, containerizing the app itself, CI.** Only Postgres runs in Docker for V1.
- **Down/rollback migrations.** drizzle-kit generates forward migrations only; revisit if a rollback is needed.
- **`drizzle-zod`, Drizzle Studio, relational queries, migrating as a separate deploy step.** Not needed for one local table.
- **QR codes, bulk creation, custom domains.**
- **Frontend framework and styling system.** A plain HTML form is enough.

## Decisions Log

| Date       | Decision                                                                                                             | Why                                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-17 | Local-only V1                                                                                                        | No public exposure, so rate limiting and abuse checks are deferred                                                                       |
| 2026-12-17 | `302` redirects                                                                                                      | Keeps clicks visible for future analytics                                                                                                |
| 2026-12-17 | Case-sensitive aliases                                                                                               | Matches base62 codes; simpler lookups                                                                                                    |
| 2026-12-17 | PostgreSQL (Docker Compose) instead of SQLite                                                                        | User preference; matches the likely production store                                                                                     |
| 2026-12-17 | Postgres on `127.0.0.1:55433`, app `PORT` 3030, Node 26                                                              | Ports 5433 and 3000 already in use locally; Node 26 is installed and is the current LTS                                                  |
| 2026-12-24 | Integration tests on Testcontainers (one `postgres:17` per run); `TEST_DATABASE_URL` and the Compose test DB removed | Self-contained `npm test`, no shared test state, can't touch dev data (SPEC-testcontainers.md)                                           |
| 2026-12-24 | Drizzle ORM + drizzle-kit migrations replace raw SQL and `db/schema.sql`; baseline migration is `IF NOT EXISTS`      | Typed queries from one schema, versioned migrations before the schema grows; existing dev DB adopted without data loss (SPEC-drizzle.md) |

## Open Questions

None.
