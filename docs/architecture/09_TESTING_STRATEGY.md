# 09 — Testing Strategy

**Date:** 2026-11-06 · Baseline: 211 vitest tests, TDD as repo norm, real test DB with truncate-between-tests and `fileParallelism: false`. The strategy's first rule: **protect what already works** — the action-level integration suites are the backbone; everything added supplements them.

## 1. The pyramid, adapted to this architecture

```
        /\          E2E (Playwright smoke)          — few, slow, Phase 3+
       /──\         Contract tests (OpenAPI)        — Phase 3+, per endpoint
      /────\        Integration (actions + real DB) — the backbone, 211 today
     /──────\       Unit (pure policy: lifecycle, floors, estimates, slug, validation)
```

| Level | Tool | What it proves | Volume target |
| --- | --- | --- | --- |
| Unit | vitest | policy math & rules in isolation | grows with policy; cheap |
| Integration | vitest + real Postgres (docker compose) | action/use-case behavior against the DB, incl. constraints | **the majority** — keep |
| Contract | vitest route-handler tests + `@redocly/cli` lint | REST responses match `04_OPENAPI.yaml` | per endpoint, Phase 3 |
| E2E | Playwright | a visitor/family member can actually do the thing in a browser | ~6–10 scenarios |
| Security | vitest (sweeps) + audit skill runs | unauthenticated callers are rejected *everywhere*; scopes hold | sweep = 1 suite |
| Performance | k6 (optional) + Vercel metrics | export path & showcase p95 | 2 scenarios, Phase 5 |

## 2. Unit tests (policy layer)

Existing strength (`lifecycle`, `floors`, `estimates`, `slug`, `validation`, `attention`, `i18n`, `backup/plan`). Rules going forward: policy stays pure (no DB, no Next imports — the dependency rule makes it testable by construction); use-case extraction (file `00` §4) adds service-level unit tests with a fake Prisma where pure-policy tests end — introduce the fake **only** where the DB round-trip isn't the point (the existing DB round-trip suites already cover the point where it is).

## 3. Integration tests (the backbone)

Keep the established pattern: real test database (`TEST_DATABASE_URL` via docker compose), truncate between tests, sequential files, actions called through their public contract, `next/cache` mocked (a missing mock export kills whole suites — known gotcha, kept). Additions:

- **Use-case suites** mirror action suites once `service.ts` exists (Phase 3–4): same fixtures, assertions on returned types + DB rows.
- **Revalidation assertions**: with extraction, the actions adapter alone owns `revalidate*` — test that each adapter calls the right invalidation (mock `next/cache`, assert calls), so cache-truth can't silently detach from mutations.

## 4. API contract tests (Phase 3, new)

1. **Spec lint in CI:** `npx @redocly/cli lint docs/architecture/04_OPENAPI.yaml` — the spec itself can't rot (also catches the YAML breaking).
2. **Response validation:** each route-handler test asserts status, headers (`X-Request-Id`, `RateLimit-*`, ETag) and validates the JSON body against the OpenAPI schema component (via `ajv` compiled from the spec, or redocly's SDK). The `Problem` schema carries `requestId` in its **required** array — every error-shaped response is therefore also asserted to include it. The spec becomes *load-bearing*: it stops being documentation drift and becomes the test fixture.
3. **Error-shape suite:** one table-driven suite asserting every documented error code maps to the right status + problem+json shape (401/403/404/409-gate/422/429) — the export-gate and lockout messages ride the same contract. Two more rows: the 4.5 MB API upload cap → `413` (the 12 MB action cap must NOT be accepted on the API path, file `03` §7), and the collection-ETag rule (file `03` §10) — asserted with a Prisma query-count spy where the fixture exists (nice-to-have Phase 3): a list read that fires an aggregate query just to build its ETag fails the test.

## 5. End-to-end tests (Phase 3+, new)

Playwright, run locally (Docker Desktop up) and later against a **Neon branch** per feature — Neon branching gives every PR an isolated prod-shaped DB for free (verify plan limits before committing; ASSUMPTION). Scenarios (smoke set):

1. Visitor: showcase loads → piece page → category page (public wall intact).
2. Family: login (test seed) → create draft → upload photo (mock Cloudinary in the browser route? **No** — run against a real test Cloudinary *folder*, or intercept the upload request; decide at build time, both are standard) → transition CATALOGED → see it on the showcase after revalidation.
3. Export gate: activate an international listing on an uncleared 50+ item → gate message appears (the ADR-0002 story, browser-level).
4. Delete guard: DRAFT deletes; CATALOGED refuses.
5. Language toggle: EN/ID on showcase.
Run nightly locally + pre-release; not on every push (E2E is the slow lane).

## 6. Security tests

- **Authz sweep (Phase 2):** one generated suite iterating **every** route handler + every mutating action, asserting unauthenticated → `ForbiddenError`/401. Guards are uniform today; the sweep keeps them uniform forever (the export-gate three-seam saga is why "keep them uniform" needs a test).
- **Scope matrix (Phase 4):** table of token-scope × endpoint asserting 200/403 per `03` §3 — finance stripping gets explicit tests (`_omitted` present, no finance keys anywhere in the body).
- **Idempotency tests (Phase 4):** replay same-key-same-body → stored response; same-key-different-body → 409.
- **Redaction test:** logger output for a fixture "error containing a connection string" contains no `postgres://` — the `c974fe6` lesson as a permanent test.
- Annual: rerun the security-audit skill (run-1 precedent; output outside the repo).

## 7. Performance / load tests (Phase 5, minimal)

- k6 (or `autocannon`) two scenarios only: showcase landing at 50 rps for 2 min (edge cache behavior) and `POST /v1/exports` with 25 items (worst-case sync export). Pass criteria: p95 < 1.5 s showcase, export < 60 s deadline, zero 5xx.
- Vercel/Neon dashboards are the everyday perf signal; k6 exists to *rehearse* the worst case before the family shows the site around.

## 8. Mutation testing (Phase 6, optional)

StrykerJS **on the policy layer only** (`lifecycle`, `floors`, `estimates`, `validation` — few hundred lines, where a surviving mutant is a real logic hole). Full-repo mutation is compute-theater for a 13-module app; recorded as the boundary.

## 9. Test data strategy

- Fixtures/factories in `src/test/` (already the home of helpers); every suite seeds its own minimal data via factories, truncation guarantees isolation.
- **Never real family data** in tests or fixtures — synthetic names/stories only (CONFIDENTIAL class rule, file `08` §3). The research-data leak made this rule non-negotiable in git-adjacent artifacts.
- Seed script (`prisma/seed.ts`) grows a `--demo` profile for E2E (deterministic items, one of each state, one uncleared international listing).
- API contract tests use the same factories; tokens are minted per-test against the test DB (hash-then-store path exercised too).

## 10. Environment strategy

| Env | DB | Data | Purpose |
| --- | --- | --- | --- |
| Local dev | docker compose `antiques-db` | seed/demo | daily work |
| Test (vitest) | `TEST_DATABASE_URL` (docker, separate DB) | per-test fixtures, truncated | CI + local gate |
| Preview/E2E | Neon branch (verify) or local | demo profile | PR-level confidence |
| Production | Neon pooled + direct (migrations) | real | live |

Production secrets never reach test envs; the test DB is disposable by design (truncate). CI runs the full gate: typecheck (after `next typegen`) → lint → vitest → build (file `10`).

## 11. UNKNOWN / ASSUMPTION

- ASSUMPTION: Neon free plan supports branch-per-PR at the volume needed. If not, E2E runs locally only (still valuable).
- UNKNOWN: Owner appetite for Playwright maintenance. Mitigation: the smoke set stays ≤ 10 scenarios; anything beyond is Phase 6.
