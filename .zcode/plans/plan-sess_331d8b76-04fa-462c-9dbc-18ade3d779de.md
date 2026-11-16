# Phase 4 — API v1 write surface (core: PR 4.1–4.3)

## Context

Phase 3 shipped the read-only API (tokens + 8 GET routes, 367→379 tests). The accepted design docs — `docs/architecture/02` (ADR-0005), `03_API_V1_DESIGN.md`, `11_MIGRATION_ROADMAP.md`, `04_OPENAPI.yaml` — already pre-specify Phase 4 in detail: 20 write endpoints, the exact `ApiIdempotencyKey` schema (03 §8), rate limits (30 writes/min per token, 03 §9), audit-in-transaction rule (03 §11), and every operation marked `x-phase: 4` in the OpenAPI file. What's missing is only the execution plan and the code.

**Owner decisions (2026-11-16):** build the core now — PR 4.1–4.3 (14 of 20 ops); park the settings/social/exports tail (4.4). First real consumer: **PowerShell scripts recording sales & valuations after dealer trips** — that slice gets the most care and shapes the acceptance examples.

## Ground rules (inherited from the accepted design — reused, never re-invented)

- **Two adapters, one use-case layer** (ADR-0005): routes call new *write* service functions; the existing FormData actions become thin adapters calling the same functions. The state machine, SKBCB export gate (all 3 seams), completeness gate and photo caps are inherited, not duplicated. Routes never import `@/lib/db` (lint-guarded rule).
- **No new scopes, no new error codes**: writes are guarded by the already-declared `catalog:write` / `settings:write` / `export:run`; the Settings token form auto-renders new checkboxes via `API_SCOPES` (labels already exist). Error codes reuse the closed union in `src/lib/api/problem.ts` (`CONFLICT_STATE`, `GATE_EXPORT_BLOCKED`, `PHOTO_LIMIT`, `PAYLOAD_TOO_LARGE`, `RATE_LIMITED`, `IDEMPOTENCY_REPLAY_CONFLICT`).
- **Every write**: one `AuditEvent` row (`actorType: TOKEN`) in the **same transaction** as the mutation, plus the shared revalidation (`revalidateItemPages` / `revalidateShowcaseAndSettings` from `src/lib/revalidate.ts`).
- **Strict JSON bodies** (03 §6): unknown fields → `422 VALIDATION_FAILED` with `fieldErrors`. Reuse the hand-rolled validators (no zod) by extracting pure `parseX(body)` functions from the FormData actions — `validateItemForm` in `src/lib/catalog/validation.ts` is the model; `fiftyYearsOld` becomes an explicit JSON boolean.
- **Money/date wire rules** (03 §1/§6): `amount` string decimals (regex `^\d{1,10}(\.\d{1,2})?$`), `amountIdr` integers, currency allowlist, ISO dates not in the future (14 h slack).
- **Idempotency** (03 §8, schema verbatim): `POST`s accept optional `Idempotency-Key` (≤128 chars); same key + same request hash → replay stored response; same key + different body → `409 IDEMPOTENCY_REPLAY_CONFLICT`; `PUT /v1/items/{id}/sale` needs no key (`itemId @unique` is the mechanism). Keys expire in 24 h, purged by the daily maintenance cron.
- **Rate limiting** (03 §9): fixed-window counters on the `ApiToken` row (`windowStartedAt`/`windowCount`), 120 req/min reads, 30 req/min writes → `429` + `RateLimit-*` / `Retry-After`.
- **Photo uploads**: multipart; enforce 4.5 MB **before** touching Cloudinary → `413 PAYLOAD_TOO_LARGE` (documented UI 12 MB / API 4.5 MB asymmetry); `export const maxDuration = 60; export const runtime = "nodejs"` on the upload route.
- **PATCH concurrency (one small spec amendment)**: `PATCH /v1/items/{id}` honours `If-Match` with the detail route's existing weak ETag; mismatch → `412`. Recorded in 03/04 when the PR lands.

## PR breakdown (each: tests first → redocly green → full suite → deploy + smoke → CHANGELOG same-day)

### PR 4.1 — the write foundation (one expand-only migration)
- Migration: `ApiIdempotencyKey` model (03 §8 verbatim: `@@unique([tokenHash, key])`, `@@index([expiresAt])`) + `windowStartedAt`/`windowCount` columns on `ApiToken`. Applied LOCAL first; `DATABASE_URL="<pooled>" npm run db:deploy` with the pasted Neon URL before deploy (Batch A choreography).
- Extract the duplicated 401 preamble from all 8 read routes into one guard (`src/lib/api/guard.ts`) — read behaviour stays byte-identical (contract suites pin it).
- New modules: `src/lib/api/body.ts` (strict parse → 422), `idempotency.ts` (claim/replay/409; the unique constraint is the race guard), `rate-limit.ts` (fixed-window check+count → 429), `audit.ts` (TOKEN-actor audit writer usable inside a tx).
- Maintenance cron: purge expired idempotency keys.
- Tests: scope-matrix walker extended to write verbs (anonymous → 401, wrong-scope → 403, valid → past guard), idempotency suite (replay / conflict / concurrency loser), rate-limit window suite.

### PR 4.2 — catalog writes (6 ops)
- `POST /v1/items` (create DRAFT) · `PATCH /v1/items/{id}` (partial; state-locked fields refuse; export-gate seam 3; If-Match) · `DELETE /v1/items/{id}` (DRAFT-only; typed-name confirm carried in body) · `POST /v1/items/{id}/photos` · `PATCH /v1/items/{id}/photos` (`{photoIds: [...]}` reorder) · `DELETE /v1/photos/{id}` (≥1-photo rule on live items).
- Extraction round 2, catalog: `createItem/updateItem/deleteItem/addPhotos/removePhoto/reorderPhotos` become service functions on `Principal`; upload-before-transaction ordering and cap-race orphan cleanup preserved (interleaving `$transaction` spy tests, `catalog/actions.test.ts` pattern).

### PR 4.3 — lifecycle + money writes (8 ops) — the headliner
- `POST /v1/items/{id}/transitions` (one-successor machine; LISTED requires an ACTIVE listing + SKBCB gate → `409 GATE_EXPORT_BLOCKED` with the family's message strings) · `POST /v1/items/{id}/comparables` + `DELETE /v1/comparables/{id}` · `POST /v1/items/{id}/valuations` (append-only) · `POST /v1/items/{id}/listings` (PLANNED, currency forced by marketplace region) · `PATCH /v1/listings/{id}` (price on PLANNED; ACTIVATE/END; international activation hits the gate) · `PUT /v1/items/{id}/sale` (1:1; second PUT → `409 CONFLICT_STATE`; RESERVED→SOLD + LifecycleEvent + AuditEvent in one tx).
- Extraction round 2: lifecycle/listings/sales/valuation write modules.
- **Acceptance example (PowerShell, dealer-trip flow)**: mint a token with `catalog:write` → `PUT sale` on a RESERVED piece → `GET /v1/sales` shows it → `POST valuation` range → `POST comparable` evidence → double-`PUT sale` → `409` → transitions on an uncertified 50+ piece → `409 GATE_EXPORT_BLOCKED`.

### Parked (documented, not built)
PR 4.4 tail: marketplaces CRUD, `PUT forwarder-rates` / `pricing-settings` / `showcase-settings`, social posts, `POST /v1/exports` (ZIP streaming spike). The 6 ops stay marked `x-phase: 4` unshipped in `03` §4 / ROADMAP parking lot — built when a script actually needs them.

## Docs & tickets (house workflow)

- `.scratch/phase-4/spec.md` + `issues/01..03` (phase-style ticket format, `ready-for-agent` → `done` with acceptance lines).
- `docs/architecture/16_PHASE4_EXECUTION_PLAN.md` (the 14/15 series pattern).
- `03`/`04` amended in the PR that lands each wire; redocly gate stays green.
- RUNBOOK §8 "Script the cockpit via API" (mint token, PowerShell `curl.exe` patterns per the PR 3.4 usage notes) + CHANGELOG same-day entries.

## Verification

1. Docker up → `npm test` (all suites incl. new ones), `npm run typecheck`, `npx eslint . --max-warnings 1`, `npx @redocly/cli lint docs/architecture/04_OPENAPI.yaml`; `npx next typegen` before tsc after adding routes.
2. Push → `npx vercel --prod --yes` → live smoke per the PR 4.3 acceptance flow above (Owner mints the real token in Settings).
3. Owner verifies on Vercel + records acceptance lines; tickets close; migration deploy to Neon behind the pasted URL.

**Risks carried**: 4.5 MB ingress cap is a platform limit (cannot be raised); audit+lifecycle atomicity is the invariant that must never break; read-route behaviour stays pinned by the existing contract suites; `use server` files may only export async functions (parsers live in plain modules).
