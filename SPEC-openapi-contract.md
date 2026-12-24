# Spec Delta: Contract-first links API (`openapi.yaml`)

Status: approved

Base spec: [SPEC.md](SPEC.md) (LinkPulse V1). Everything not listed here is inherited unchanged.

## Objective

Make a hand-written **OpenAPI 3.1 document, `openapi.yaml`, the single source of truth** for LinkPulse's HTTP contract, before the rest of the links API is built (#3–#6). The code follows the contract, not the other way round:

- The contract is reviewed and changed first, and code and tests follow.
- TypeScript types for responses are **generated** from it, so routes can't silently return a different shape.
- **Contract tests** check every API response in the integration suite against it, so drift fails `npm test`.
- It is **linted** as part of `npm run lint`, **served** by the app at `GET /openapi.yaml`, and **browsable** at `GET /docs` (Swagger UI).

Why now: only `/health` exists in code. Writing the contract before #3 means the create, redirect and alias endpoints are built against a reviewed, machine-checkable contract instead of the prose table in SPEC.md.

## Current Behavior

- The API contract lives only as prose and tables in SPEC.md (section _API contract_).
- Implemented: `GET /health` (#1, #2). Planned and not yet built: `POST /api/links` (#3), `GET /:code` (#4), aliases (#5), web form (#6).
- Response types are hand-written. Nothing checks that responses match the documented shape.

## New Behavior

### 1. The contract: `openapi.yaml` (repo root)

A draft is included with this delta for review. It covers:

| Operation         | `operationId` | Responses                                           |
| ----------------- | ------------- | --------------------------------------------------- |
| `POST /api/links` | `createLink`  | `201 Link`, `400 / 409 / 500 ErrorResponse`         |
| `GET /{code}`     | `resolveLink` | `302` (required `Location` header), `404 text/html` |
| `GET /health`     | `getHealth`   | `200 / 503 Health`                                  |

- **Schemas:** `CreateLinkRequest`, `Link`, `ErrorResponse`, `ErrorCode` (enum), `ErrorType` (enum of URIs), `Health`. Every object schema has `additionalProperties: false`, so extra fields in a response fail the contract tests.
- `security: []` makes "no authentication in V1" explicit.
- **Not in the contract:** `GET /` (the HTML form), `GET /openapi.yaml` and `GET /docs`. They serve documents, not API operations.

**Three refinements to SPEC.md that the contract makes explicit:**

- The `500` body is now specified: `ErrorResponse` with code `INTERNAL_ERROR`. SPEC.md said "return 500" without a body.
- **Every error carries a `type` URI** (RFC 9457 style), next to `code` and `message`:
  ```json
  {
    "error": {
      "code": "ALIAS_TAKEN",
      "type": "https://linkpulse.local/errors/alias-taken",
      "message": "Alias \"launch2027\" is not available"
    }
  }
  ```
  - `type` is always `https://linkpulse.local/errors/` plus the kebab-case form of `code`. The five allowed values are an enum in the contract.
  - These URIs are fixed identifiers. They don't depend on `BASE_URL`, nothing serves them, and clients must not try to open them.
  - The `Content-Type` stays `application/json`. The body isn't a full RFC 9457 problem document, so `application/problem+json` would be misleading.
  - In code, `type` is derived from `code` in one place (`errorType(code)` in `src/api/contract.ts`), never written by hand in routes.
- Reserved aliases gain `docs` and `openapi.yaml`, because they are now routes. The full list: `api`, `health`, `static`, `docs`, `openapi.yaml`, `favicon.ico`, `robots.txt`.

### 2. Generated types

- `npm run api:types` runs `openapi-typescript openapi.yaml -o src/api/openapi.gen.ts`.
- The generated file is **committed**, so `build` and `typecheck` don't need the generator. It's never edited by hand.
- `src/api/contract.ts` re-exports friendly aliases: `type Link = components['schemas']['Link']`, `ErrorResponse`, `ErrorCode`, `ErrorType`, `Health`. It also exports `errorType(code)` and `errorBody(code, message)`, which build the error envelope.
- Route handlers type their JSON responses with these aliases. For example, `c.json<Link>(body, 201)` and the error helper takes an `ErrorCode`.
- `npm run api:check` regenerates to a temp file and fails if it differs from the committed one. It is part of `npm run lint`.

The domain `Link` in `src/links/repository.ts` (with `createdAt: Date` and `isCustom`) stays separate. Routes map domain → contract shape in one function, `toLinkResponse()`.

### 3. Request validation stays in Zod

Zod in `src/links/validation.ts` still validates requests and produces the error codes. To keep Zod and the contract in sync, a unit test loads `openapi.yaml` and checks that the limits Zod uses (URL max length 2048, alias length 3–32 and pattern, reserved-word list) equal the ones in `CreateLinkRequest`. The reserved words are a machine-readable vendor extension on the `alias` property, `x-reserved-words`.

### 4. Contract tests

- `tests/helpers/contract.ts` exports `expectToMatchContract(res, operationId)`. It loads `openapi.yaml` once and compiles response schemas with Ajv (JSON Schema 2020-12 + formats). It fails when:
  - the status code isn't documented for that operation,
  - the `Content-Type` doesn't match,
  - the JSON body doesn't validate,
  - a required header (`Location` on 302) is missing.
- Every integration test that calls `POST /api/links`, `GET /{code}` or `GET /health` asserts `expectToMatchContract`. `tests/integration/health.test.ts` is updated in the contract-foundation task.
- A coverage test makes sure every `operationId` × documented status in `openapi.yaml` is hit by at least one test. Each 500 path is triggered with an injected failing dependency.

### 5. Lint

- `npm run lint` becomes `eslint . && prettier --check . && redocly lint openapi.yaml && npm run api:check`.
- `redocly.yaml` extends `recommended`, with three rules turned off and the reason commented for each: `no-server-example.com` (local-only), `operation-2xx-response` (`/{code}` is a redirect), `operation-4xx-response` (`/health` takes no input).

### 6. Serving the contract and docs

- **`GET /openapi.yaml`** returns the file byte-for-byte, with `Content-Type: application/yaml`. It is read once at startup with the same path logic as `db/schema.sql`.
- **`GET /docs` works with no internet access.** It is a small HTML page served by the app, loading Swagger UI from the app itself:
  - The page sits in `src/routes/docs.ts`. It loads `/docs/assets/swagger-ui.css` and `/docs/assets/swagger-ui-bundle.js` and starts Swagger UI with `url: '/openapi.yaml'` and `validatorUrl: null`, which turns off the online validator badge (validator.swagger.io).
  - `/docs/assets/*` serves those two files from the `swagger-ui-dist` package in `node_modules`, located with its `getAbsoluteFSPath()`. Only the two needed files are served, not the whole directory.
  - **No CDN, font or other external URL** is referenced by the page.
  - `@hono/swagger-ui` is **not** used, because it hard-codes jsDelivr CDN URLs.
- All of these routes are registered before `GET /:code`. The reserved alias `docs` also covers `/docs/assets/*`.

### 7. SPEC.md after this delta ships

The _API contract_ section in SPEC.md is replaced by a short summary and a pointer: "The HTTP contract is `openapi.yaml`." The reserved-word list and `500` body are updated, and the decisions log records the change. Then `Status:` here becomes `implemented`.

## Dependencies (new)

| Package                       | Kind    | Purpose                                                              |
| ----------------------------- | ------- | -------------------------------------------------------------------- |
| `swagger-ui-dist` 5.x         | runtime | Self-hosted Swagger UI assets for `/docs` (~13 MB in `node_modules`) |
| `openapi-typescript` 7.x      | dev     | Type generation                                                      |
| `@redocly/cli` 2.x            | dev     | Contract lint                                                        |
| `ajv` 8.x + `ajv-formats` 3.x | dev     | Response validation in contract tests                                |
| `yaml` 2.x                    | dev     | Load `openapi.yaml` in tests                                         |

## Project Structure (additions)

```
openapi.yaml              → The HTTP contract (source of truth)
redocly.yaml              → Lint config
src/api/openapi.gen.ts    → Generated types (committed, never hand-edited)
src/api/contract.ts       → Friendly type aliases + toLinkResponse()
src/routes/docs.ts        → GET /openapi.yaml, GET /docs, GET /docs/assets/*
tests/helpers/contract.ts → expectToMatchContract()
tests/unit/contract-sync.test.ts        → Zod limits == openapi.yaml limits
tests/integration/contract-coverage.test.ts → every documented status is exercised
tests/integration/docs.test.ts              → /openapi.yaml, /docs, /docs/assets/* (offline)
```

## Success Criteria

1. `npx redocly lint openapi.yaml` passes with no errors or warnings, using `redocly.yaml`.
2. `npm run api:types` produces `src/api/openapi.gen.ts` identical to the committed file, and `npm run api:check` fails when `openapi.yaml` changes without regenerating.
3. Route handlers for `/health` and `/api/links` use types from `src/api/contract.ts`. Returning a field that isn't in the contract (e.g. `isCustom`) is a type error.
4. Every integration test hitting `createLink`, `resolveLink` or `getHealth` calls `expectToMatchContract`. Returning an undocumented status, or a body with an extra or missing field, makes `npm test` fail. This is shown by a self-test of the helper with deliberately wrong responses.
5. Every documented (operation, status) pair in `openapi.yaml` is exercised by at least one test.
6. The Zod limits and reserved words equal those in `openapi.yaml` (unit test).
7. `GET /openapi.yaml` returns 200 `application/yaml` with the exact file contents. `GET /docs` returns 200 HTML that loads Swagger UI with `/openapi.yaml`.
8. **Offline docs:** the `/docs` HTML has no `http://` or `https://` URL that points outside the app (test). `GET /docs/assets/swagger-ui-bundle.js` and `GET /docs/assets/swagger-ui.css` return 200 with JS and CSS content types. Any other `/docs/assets/*` path returns 404. Manually, with networking off, `http://localhost:3030/docs` renders all three operations.
9. **Error `type`:** every `400`/`409`/`500` response has `error.type` equal to `https://linkpulse.local/errors/` plus kebab-case(`error.code`). This is enforced by the contract enum, and a unit test covers `errorType()` for all five codes.
10. `alias: "docs"` and `alias: "openapi.yaml"` return `409 ALIAS_TAKEN`. (Enforced once aliases exist in #5; the reserved-word list changes in the contract-foundation task.)
11. **Must not change:** every behavior and success criterion in SPEC.md other than the three refinements above. `/health` keeps its 200/503 bodies, and all existing tests keep passing.
12. `npm test`, `npm run lint`, `npm run typecheck` and `npm run build` pass. Coverage on `src/links/**` stays ≥ 90%.

## Boundaries (deltas only)

- **Always:**
  - Change `openapi.yaml` first, and regenerate types in the same commit.
  - Add `expectToMatchContract` to every new API integration test.
- **Ask first:**
  - Any change to `openapi.yaml` that breaks existing clients (removing or renaming a field, path or status, or tightening a constraint).
  - Additive changes are fine without asking, but they must be in the same PR as the code.
- **Never:**
  - Hand-edit `src/api/openapi.gen.ts`.
  - Reference a CDN or any external URL from `/docs` or the app's pages.
  - Return a status, header or field from an API route that isn't in `openapi.yaml`.
  - Switch to code-first generation (e.g. `@hono/zod-openapi`), which would make the code, not the contract, the source of truth.

## Impact on the existing plan

#3–#6 are still valid but will be built against the contract. Planning (after approval) will:

- add one **contract-foundation** task before #3 (contract, tooling, generated types, contract helper, `/health` migrated, `/openapi.yaml` and `/docs`),
- add the "uses contract types + `expectToMatchContract`" acceptance criterion to #3, #4 and #5,
- update `tasks/plan.md` and the issue bodies.

## Out of Scope (Deferred)

- **Runtime request/response validation from the spec** (e.g. openapi middleware). Contract tests cover drift without runtime cost.
- **Generated API clients/SDKs.** There are no external consumers yet.
- **Mock server from the contract** (e.g. Prism). The web form is small enough to build against the real API.
- **API versioning** (`/v1/...`). Revisit before any public release.
- **Breaking-change detection between contract versions** in CI (e.g. `oasdiff`). There's no CI yet.
- **Resolvable error pages** at the `type` URIs. The URIs are identifiers only in V1.
- **Full RFC 9457 problem documents** (`application/problem+json` with `title`, `status`, `instance`). V1 keeps its `error` envelope and adds only `type`.

## Decisions (2026-12-24)

| Decision                                                                                                      | Why                                                       |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `/docs` must work without internet: self-host Swagger UI from `swagger-ui-dist` instead of `@hono/swagger-ui` | User requirement; `@hono/swagger-ui` hard-codes jsDelivr  |
| 5 dev deps + 1 runtime dep approved                                                                           | Needed for type generation, contract tests and lint       |
| `500` body is `INTERNAL_ERROR`                                                                                | Approved                                                  |
| Every error gets a `type` URI (`https://linkpulse.local/errors/<kebab-code>`)                                 | User asked for a URI on errors; RFC 9457-style identifier |

## Open Questions

None.
