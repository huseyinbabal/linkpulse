# LinkPulse V1 — Task List

Source: SPEC.md · Plan: tasks/plan.md

## Phase 1: Foundation

- [ ] **Task 1: Project scaffold, tooling and `/health` via `createApp`**
  - Description: First apply the approved environment changes to SPEC.md (Postgres port 55433, `PORT` 3030, Node 26). Then set up an npm project with TypeScript strict mode, ESLint, Prettier and Vitest (coverage threshold of 90% on `src/links/**`), plus `.gitignore` and `.env.example`. Add `config.ts` (env parsing with defaults) and `createApp()` with `GET /health` returning `{ status: 'ok' }`, using an injected `checkDb` function.
  - Acceptance:
    - [ ] `GET /health` returns 200 `{status:"ok"}` when `checkDb` resolves, and 503 when it rejects
    - [ ] `config.ts` applies the spec defaults and honors env overrides
    - [ ] All npm scripts from the SPEC Commands section exist
  - Verify: `npm test && npm run lint && npm run typecheck && npm run build`
  - Files: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `vitest.config.ts`, `.prettierrc`, `.gitignore`, `.env.example`, `src/config.ts`, `src/app.ts`, `tests/unit/config.test.ts`, `tests/integration/health.test.ts`
  - Depends on: none · Size: M (mostly config files)

- [ ] **Task 2: Postgres via Compose, schema, repository and runnable server**
  - Description: Add `docker-compose.yml` (`name: linkpulse`, postgres:17, `127.0.0.1:55433`, volume `linkpulse_pgdata`, init script creating `linkpulse_test`), and `db/schema.sql`. Add `db.ts` with `createPool` and `applySchema`. Add `repository.ts` with a `LinkRepository` interface and a Postgres implementation (`insertIfAbsent`, `findByCode`), plus an in-memory test helper. Add `server.ts` (pool → schema → `createApp` → listen).
  - Acceptance:
    - [ ] `insertIfAbsent` returns the row, or `null` on a code conflict; `findByCode` is case-sensitive
    - [ ] Applying the schema twice succeeds
    - [ ] `npm run db:up && npm run dev`, then `curl localhost:3030/health`, returns 200
  - Verify: `npm run db:up && npm test`; the manual curl above
  - Files: `docker-compose.yml`, `db/schema.sql`, `db/init/01-create-test-db.sql`, `src/db.ts`, `src/links/repository.ts`, `src/server.ts`, `tests/helpers/test-db.ts`, `tests/helpers/memory-repo.ts`, `tests/integration/repository.test.ts`
  - Depends on: Task 1 · Size: M

### Checkpoint 1: Foundation

- [ ] `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` all pass
- [ ] `docker compose ps` shows `linkpulse-postgres-1` healthy; `/health` returns 200

## Phase 2: Core slices

- [ ] **Task 3: Create a short link with a random code**
  - Description: Add URL validation (Zod: absolute, http/https only, ≤ 2048 chars), the base62 code generator (`crypto.randomInt`, length 7), and `createLink` in the service, with retry on conflict up to 5 times. Add `POST /api/links` mapping results to 201/400/500 and building `shortUrl` from `BASE_URL`. The alias field is not accepted yet.
  - Acceptance:
    - [ ] A valid URL gets 201 with a 7-char base62 code and `shortUrl = BASE_URL/code`; the row is in Postgres (SC1)
    - [ ] Missing, relative, `javascript:`/`data:`/`ftp:`, or over-2048-char URLs get 400 `INVALID_URL`; bad JSON gets 400 `INVALID_BODY` (SC5)
    - [ ] The same URL posted twice gets two codes (SC7); an injected always-colliding generator gets 500 after 5 attempts
  - Verify: `npm test` (unit: validation, code-generator, service; integration: POST /api/links)
  - Files: `src/links/validation.ts`, `src/links/code-generator.ts`, `src/links/service.ts`, `src/routes/links.ts`, `src/app.ts`, plus tests in `tests/unit/` and `tests/integration/links.test.ts`
  - Depends on: Task 2 · Size: M

- [ ] **Task 4: Redirect a short code**
  - Description: Add `resolveLink` in the service and a `GET /:code` route, registered last. A known code returns 302 with `Location`; an unknown code returns 404 with an HTML "Link not found" page.
  - Acceptance:
    - [ ] Create, then `GET /<code>`, gives 302 with `Location` equal to the original URL (SC2)
    - [ ] `GET /doesnotexist` gives 404 HTML (SC6)
    - [ ] `/health` and `/api/links` still route correctly
  - Verify: `npm test`; manual `curl -i localhost:3030/<code>`
  - Files: `src/links/service.ts`, `src/routes/redirect.ts`, `src/app.ts`, `tests/unit/service.test.ts`, `tests/integration/redirect.test.ts`
  - Depends on: Task 3 · Size: S

### Checkpoint 2: Short link works end to end

- [ ] All checks pass
- [ ] Manual: `curl -X POST` creates a link; `curl -i` on the short URL redirects
- [ ] Review with human before Phase 3

## Phase 3: Remaining V1 features

- [ ] **Task 5: Custom aliases**
  - Description: Accept an optional `alias` (3–32 chars, `[A-Za-z0-9_-]`, case-sensitive). Reserved words (`api`, `health`, `static`, `favicon.ico`, `robots.txt`) and taken aliases return 409 `ALIAS_TAKEN`; an invalid format returns 400 `INVALID_ALIAS`. A stored alias has `is_custom = true`.
  - Acceptance:
    - [ ] `alias:"launch2027"` gets 201 with that code; repeating it gets 409; `"Launch2027"` gets 201 (SC3)
    - [ ] `alias:"api"` gets 409; `"a!"` or a 33-char alias gets 400 `INVALID_ALIAS` (SC4)
    - [ ] The alias redirects like a random code
  - Verify: `npm test`
  - Files: `src/links/validation.ts`, `src/links/service.ts`, `src/routes/links.ts`, `tests/unit/validation.test.ts`, `tests/integration/links.test.ts`
  - Depends on: Task 3 · Size: S

- [ ] **Task 6: Web form**
  - Description: Serve `public/index.html` at `/`, with `app.js` posting to `/api/links` (URL plus optional alias). It shows a clickable short URL on success, or the API's error message on failure. Plain HTML/CSS/JS only.
  - Acceptance:
    - [ ] `GET /` returns 200 HTML containing the form (integration test)
    - [ ] Manual: submitting a valid URL shows a short link that redirects when clicked (SC9)
    - [ ] Manual: an invalid URL or taken alias shows the API's error message inline
  - Verify: `npm test`; manual browser check at `http://localhost:3030/`
  - Files: `public/index.html`, `public/app.js`, `src/app.ts`, `tests/integration/web.test.ts`
  - Depends on: Tasks 3 and 5 (the alias field) · Size: S

### Checkpoint 3: V1 complete

- [ ] `npm test`, `lint`, `typecheck`, `build` pass; `npm run test:coverage` ≥ 90% on `src/links/**` (SC10)
- [ ] Persistence: links still redirect after restarting the app and running `db:down` + `db:up` (SC8)
- [ ] Clean-checkout run per SC9 works
- [ ] All 10 SPEC success criteria checked off; human review
