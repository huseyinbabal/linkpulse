# Implementation Plan: LinkPulse V1

Source spec: SPEC.md
Delta spec: SPEC-openapi-contract.md (approved 2026-12-24): contract-first API with `openapi.yaml` as source of truth
Delta spec: SPEC-testcontainers.md (implemented 2026-12-24): integration tests on a Testcontainers Postgres
Delta spec: SPEC-drizzle.md (approved 2026-12-24): Drizzle ORM and drizzle-kit migrations

## Overview

Build the V1 URL shortener described in SPEC.md: `POST /api/links` (random code or custom alias), `GET /:code` (302 redirect), a minimal web form at `/`, and `GET /health`. It's built in TypeScript on Node with Hono, Zod and PostgreSQL (Docker Compose), and tested with Vitest. Work is cut into vertical slices, so each task ends with something runnable and tested.

## Architecture Decisions

- **Dependency injection through `createApp({ repo, generateCode, baseUrl })`.** Unit tests use an in-memory repo; integration tests use the real Postgres repo. Only `server.ts` creates the `pg.Pool`.
- **Uniqueness lives in the database.** `INSERT ... ON CONFLICT (code) DO NOTHING RETURNING *` is the only collision check, for both random codes and aliases. There's no read-then-write race.
- **Schema applied on startup** from `db/schema.sql` (idempotent). There's no migration tool in V1. After #19 the schema is `src/db/schema.ts` (Drizzle), migrations live in `drizzle/` and run on startup and in tests. The baseline is `IF NOT EXISTS`, so the existing dev DB keeps its data.
- **Tests never touch `DATABASE_URL`.** Integration tests use `TEST_DATABASE_URL` (`linkpulse_test`), truncate before each test, and run with `fileParallelism: false`. After #16 they use a Testcontainers `postgres:17` started once per run (URL via Vitest `inject`), and `TEST_DATABASE_URL` is gone. Unit tests run as a separate Vitest project without Docker.
- **The redirect route is registered last**, so `/api/*`, `/health`, `/openapi.yaml`, `/docs*` and the static files win over `/:code`. Reserved aliases cover the same names (`x-reserved-words` in `openapi.yaml`).
- **Contract first** (delta spec): `openapi.yaml` is changed before code. Response types are generated (`src/api/openapi.gen.ts`, committed), and every API integration test calls `expectToMatchContract()`. Zod stays for request validation, kept in sync with the contract by a unit test.
- **Contract coverage via a `PENDING` list:** `contract-coverage.test.ts` requires every documented (operation, status) pair to be exercised or listed in `PENDING`. #9 starts the list with the unbuilt `createLink`/`resolveLink` pairs. #3, #4 and #5 shrink it, and it must be empty when V1 is done.
- **Offline docs:** `/docs` serves Swagger UI from `swagger-ui-dist` via the app, with no CDN and `validatorUrl: null`.

## Environment Findings (2026-12-17) — approved and applied to SPEC.md

- **Host port 5433** (spec default for Postgres) is already used by `mykalent-postgres-1`. Proposal: bind Compose Postgres to `127.0.0.1:55433`, which is free.
- **Port 3000** (spec default for `PORT`) is already used by another local Node process. Proposal: default `PORT` to `3030`, which is free.
- **Node:** the machine has Node v26.10, and Node 26 is the current LTS line. Proposal: target Node 26 (`engines: >=26`) instead of 24.

Applied to SPEC.md (Tech Stack, Configuration, Local database, decisions log) at the start of Task 1.

## Dependency Graph

```
Tooling + config (#1) ✓
   └── Postgres + schema + repository + server entry (#2) ✓
          ├── Contract tooling, generated types, contract tests (#9)
          │        └── Create link, random code (#3) ── Redirect (#4)
          │                 └── Custom alias (#5)
          │                          └── Web form (#6)
          └── /openapi.yaml + offline /docs (#10)   [independent; before #4 ideally]
   Testcontainers for integration tests (#16)   [after #9; before #5]
   Drizzle ORM + drizzle-kit migrations (#19)  [after #16; before #5]
```

## Task List

Tasks are tracked in GitHub Issues: https://github.com/huseyinbabal/linkpulse/issues. Each issue holds its acceptance criteria, verification steps and likely files. Workflow: one branch per task (`feat/<issue>-<slug>`) and one PR per task that closes its issue (`Closes #N`). Each PR is based on `main`, or stacked on the previous task's branch while that PR is still open.

### Phase 1: Foundation

1. [#1](https://github.com/huseyinbabal/linkpulse/issues/1) Project scaffold, tooling and `/health` via `createApp`
2. [#2](https://github.com/huseyinbabal/linkpulse/issues/2) Postgres via Compose, schema, repository and runnable server

### Checkpoint 1: Foundation

- [x] `npm test`, `lint`, `typecheck`, `build` pass; `db:up` + `dev` serves `/health` with the DB check

### Phase 1b: Contract foundation (SPEC-openapi-contract.md)

3. [#9](https://github.com/huseyinbabal/linkpulse/issues/9) Contract tooling, generated types and contract tests (`/health` migrated)
4. [#10](https://github.com/huseyinbabal/linkpulse/issues/10) Serve `openapi.yaml` and offline Swagger UI at `/docs`

### Checkpoint 1b: Contract in place

- [x] `npm run lint` lints `openapi.yaml` and fails on stale generated types; `/health` tests use `expectToMatchContract`
- [ ] `/docs` renders offline; review with human

### Phase 2: Core slices

5. [#3](https://github.com/huseyinbabal/linkpulse/issues/3) Create a short link with a random code (`POST /api/links`)
6. [#4](https://github.com/huseyinbabal/linkpulse/issues/4) Redirect a short code (`GET /:code`, 404 page)

### Checkpoint 2: Short link works end to end

- [x] curl create → curl redirect round trip (built server: 201, then 302 to the URL; `curl -L` reaches it)
- [ ] Review with human

### Phase 2b: Test infrastructure (SPEC-testcontainers.md)

7. [#16](https://github.com/huseyinbabal/linkpulse/issues/16) Integration tests on Testcontainers (one container per run; unit tests without Docker)

### Checkpoint 2b: Self-contained tests

- [x] `npm test` passes with the Compose DB stopped; no container left after the run; dev data unchanged; `test:unit` passes with Docker stopped

### Phase 2c: Data layer (SPEC-drizzle.md)

8. [#19](https://github.com/huseyinbabal/linkpulse/issues/19) Drizzle ORM and drizzle-kit migrations (`LinkRepository` interface unchanged)

### Checkpoint 2c: Drizzle in place

- [ ] All tests pass unchanged; existing dev DB migrated with `\d links` and data fingerprint unchanged; `db:check` catches a schema change without a migration

### Phase 3: Remaining V1 features

9. [#5](https://github.com/huseyinbabal/linkpulse/issues/5) Custom aliases (validation, reserved words, case-sensitive, 409)
10. [#6](https://github.com/huseyinbabal/linkpulse/issues/6) Web form at `/`

### Checkpoint 3: V1 complete

- [ ] All 10 SPEC.md and 12 SPEC-openapi-contract.md success criteria verified; `PENDING` is empty; coverage ≥ 90% on `src/links/**`; human review
- [ ] Fold the delta into SPEC.md (API contract section → pointer to `openapi.yaml`) and set the delta's `Status: implemented`
- [x] SPEC-testcontainers.md folded into SPEC.md in #16 and marked `implemented`
- [ ] SPEC-drizzle.md folded into SPEC.md in #19 and marked `implemented`

## Parallelization

#10 is independent of #9 and #3–#5 and can run in parallel. #4 and #5 both depend only on #3 and touch different routes, so they could also run in parallel, though both edit `PENDING`, which may cause a trivial merge conflict. #6 needs the alias field from #5. With one agent, the order above is fastest to verify.

## Risks and Mitigations

| Risk                                                                                   | Impact | Mitigation                                                                                                                             |
| -------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Port clashes with other local projects                                                 | Med    | Use 55433/3030 (checked free); keep both configurable via env                                                                          |
| Compose volume/container clash with other projects                                     | Med    | `name: linkpulse` at the top of `docker-compose.yml`                                                                                   |
| Integration tests share one DB and interfere                                           | Med    | `fileParallelism: false`, truncate before each test, separate `linkpulse_test` DB                                                      |
| `/:code` route shadows `/api`, `/health` or static files                               | Med    | Register the redirect last; reserved-word list; a test for each reserved path                                                          |
| Static serving with `@hono/node-server/serve-static` behaves differently from expected | Low    | Covered by an integration test in Task 6 that `GET /` returns the HTML                                                                 |
| Coverage threshold missed                                                              | Low    | Configure the Vitest threshold in Task 1 so it fails early                                                                             |
| Integration tests now require Docker                                                   | Low    | `npm run test:unit` runs without Docker; a clear fail-fast message when Docker is down (#16)                                           |
| Baseline migration fails on the existing dev DB (`links` already exists)               | Med    | Baseline edited to `CREATE TABLE IF NOT EXISTS`; verified against the dev DB with a before/after `\d links` and data fingerprint (#19) |
| Drizzle schema drifts from migrations                                                  | Med    | `npm run db:check` in `npm run lint` (#19)                                                                                             |
| Zod and `openapi.yaml` limits drift apart                                              | Med    | `contract-sync.test.ts` compares them (#3, #5)                                                                                         |
| Generated types go stale                                                               | Med    | `api:check` in `npm run lint`                                                                                                          |
| Swagger UI reaches the internet (fonts, validator badge)                               | Low    | `validatorUrl: null`; test that `/docs` HTML has no external URLs; manual offline check (#10)                                          |
| `swagger-ui-dist` path resolution differs between `tsx` and `dist/`                    | Low    | Resolve with `getAbsoluteFSPath()` at startup; covered by `docs.test.ts` and a manual `npm start` check                                |

## Open Questions

None.
