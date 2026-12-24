# Spec Delta: Integration tests on Testcontainers

Status: implemented

Base spec: [SPEC.md](SPEC.md) (LinkPulse V1), together with [SPEC-openapi-contract.md](SPEC-openapi-contract.md). Everything not listed here is inherited unchanged.

## Objective

Integration tests start **their own throwaway PostgreSQL with Testcontainers** instead of depending on the Docker Compose database:

- **Self-contained:** `npm test` works from a clean checkout with only Docker running. There's no `npm run db:up` first and no shared, long-lived test database whose state can leak between runs.
- **Isolated from development:** tests can never touch the dev database (`linkpulse`), because they don't know its address.
- **No fixed ports:** the container gets a random host port, so it can't clash with the other local Postgres containers on this machine (5432–5434 and 55433 are in use).

## Current Behavior

- `SPEC.md` (Configuration, Local database, Testing Strategy, Boundaries) works like this:
  - Integration tests connect to `TEST_DATABASE_URL`, by default `postgres://linkpulse:linkpulse@localhost:55433/linkpulse_test`.
  - That database is created in the Compose Postgres by `db/init/01-create-test-db.sql`.
  - `npm test` needs `npm run db:up` first; without it the integration tests fail with connection errors.
- `tests/helpers/test-db.ts` builds its pool from `loadConfig().testDatabaseUrl`. `tests/integration/db.test.ts` does the same directly.
- Test files run serially (`fileParallelism: false`) and truncate `links` before each test.
- `npm run test:unit` runs `tests/unit` only. It needs no DB, but it is the same Vitest config.

## New Behavior

### 1. One container per test run

- A Vitest **`globalSetup`** (`tests/setup/postgres.ts`) starts a single `postgres:17` container with `@testcontainers/postgresql` before any integration test file runs, and stops it after the run.
  - The image matches `docker-compose.yml`, so tests and dev use the same Postgres version.
- The setup passes the container's connection URI to tests with Vitest's `provide` / `inject`, typed through `ProvidedContext`. No environment variables or files are used. The URI uses a random mapped host port.
- **What stays the same:** test files still run serially, still call `applySchema` (idempotent), and still `TRUNCATE links` before each test. Only where the database comes from changes.
- Testcontainers' reaper (Ryuk) stays enabled, so the container is removed even if the test process is killed.

### 2. Unit tests don't start Docker

- `vitest.config.ts` defines two **Vitest projects**:
  - `unit` (`tests/unit/**`): no global setup.
  - `integration` (`tests/integration/**`): has the Postgres global setup.
- `npm test` runs both projects. `npm run test:unit` becomes `vitest run --project unit` and works with Docker stopped.
- Coverage (`npm run test:coverage`) still covers both projects, and the threshold (≥ 90% lines on `src/links/**`) is unchanged.

### 3. Always Testcontainers: the test database setting is removed

- `TEST_DATABASE_URL` and `Config.testDatabaseUrl` are **removed** from `src/config.ts`, its unit test and `.env.example`. There's no override and no fallback to an external DB.
- `tests/helpers/test-db.ts` and `tests/integration/db.test.ts` get the URL only from `inject('databaseUrl')`.
- If Docker isn't reachable, the global setup fails fast with: `Integration tests need Docker (Testcontainers). Start Docker, or run unit tests only: npm run test:unit`. It doesn't hang or show a raw stack trace first.

### 4. Compose is for development only

- `db/init/01-create-test-db.sql` and the `./db/init` volume mount in `docker-compose.yml` are **removed**. Compose runs only the dev database `linkpulse`.
- The existing `linkpulse_pgdata` volume still contains the old `linkpulse_test` database. It is **left alone**: nothing drops it or deletes the volume, and nothing uses it.

### 5. SPEC.md after this delta ships

These sections are folded into `SPEC.md`:

- Configuration table (`TEST_DATABASE_URL` row removed)
- Local database (no test DB or init script)
- Commands (`npm test` doesn't need `db:up`; `test:unit` uses `--project unit`)
- Testing Strategy (Testcontainers, the two projects)
- Boundaries (test DB rule reworded, see below)
- Decisions log

Then `Status:` here becomes `implemented`.

## Dependencies (new)

| Package                            | Kind | Purpose                                    |
| ---------------------------------- | ---- | ------------------------------------------ |
| `@testcontainers/postgresql` 12.x  | dev  | Postgres container for integration tests   |
| `testcontainers` 12.x (transitive) | dev  | Container runtime used by the module above |

## Project Structure (changes)

```
tests/setup/postgres.ts       → NEW: Vitest globalSetup, starts/stops the container, provides databaseUrl
tests/helpers/test-db.ts      → uses inject('databaseUrl') instead of TEST_DATABASE_URL
vitest.config.ts              → two projects: unit, integration (with globalSetup)
db/init/                      → REMOVED
docker-compose.yml            → db/init mount removed
src/config.ts, .env.example   → TEST_DATABASE_URL removed
```

## Success Criteria

1. With the Compose database stopped (`npm run db:down`) and Docker running, `npm test` passes: every existing test, unchanged in what it asserts.
2. During a run, `docker ps` shows a `postgres:17` container with a random host port. After the run, no Testcontainers container is left (`docker ps -a --filter label=org.testcontainers=true` shows none apart from the reaper, which exits by itself).
3. **Dev data is untouched:** rows in the dev `linkpulse.links` table (Compose up) are identical before and after `npm test`.
4. `npm run test:unit` passes with Docker stopped and starts no container.
5. With Docker stopped, `npm test` fails within 30 s with the message from §3, not a hang or a raw stack trace.
6. `TEST_DATABASE_URL` / `testDatabaseUrl` no longer appear anywhere in `src/`, `tests/`, `.env.example` or `docker-compose.yml`. `db/init/` is gone.
7. The full `npm test` run, including container start, stays under 30 s on the dev machine. The measured time is recorded in the PR.
8. **Must not change:** application code and behavior (`src/` except `config.ts`), the dev workflow (`npm run db:up && npm run dev`), coverage ≥ 90% on `src/links/**`, and `npm run lint`, `typecheck` and `build` all passing.

## Boundaries (deltas only)

- **Always:**
  - New integration tests get their database from `tests/helpers/test-db.ts`, which means the Testcontainers instance.
- **Ask first:**
  - Changing the test Postgres image or version. It should stay equal to the Compose image.
  - Enabling parallel test files.
- **Never:**
  - Connect tests to the Compose database or any fixed host or port. This replaces "Point tests at `DATABASE_URL`; tests use `TEST_DATABASE_URL` only".
  - Disable Ryuk or keep containers running after the test run.
  - Drop the `linkpulse_test` database or delete the `linkpulse_pgdata` volume as part of this change.

## Impact on the existing plan

One new task, done **before #5**. #5 adds alias integration tests, which should be written against the new setup:

- Testcontainers global setup and Vitest projects
- Moving the helper and `db.test.ts` to `inject`
- Removing `TEST_DATABASE_URL`, `db/init` and the Compose mount
- Folding the changes into `SPEC.md`

It's around 8 small files. Planning (after approval) creates the issue and updates `tasks/plan.md`.

## Out of Scope (Deferred)

- **Parallel test files with a database per worker.** Serial runs are fast enough today; this needs "Ask first".
- **Container reuse between runs** (`withReuse()`). It's faster but leaves a container running between runs, which conflicts with the "no leftovers" criterion.
- **CI setup.** There's no CI yet.
- **Testcontainers for the dev environment.** Compose stays the dev database.

## Open Questions

None. Decisions (2026-12-24):

- one container per test run,
- always Testcontainers (no `TEST_DATABASE_URL` override),
- remove the Compose test database setup without deleting existing data.
