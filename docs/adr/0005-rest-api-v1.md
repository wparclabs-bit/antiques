# ADR-0005 — REST API v1 alongside Server Actions

**Status:** Accepted
**Decision Date:** 2026-11-07
**Accepted By:** Owner
**Implementation Order:** Phase 1 Hardening → Phase 2 Observability → Phase 3 Read API
**Promoted from:** [`docs/architecture/02_ADR_REST_API_VS_SERVER_ACTIONS.md`](../architecture/02_ADR_REST_API_VS_SERVER_ACTIONS.md) (working copy retained there; keep future edits in sync)
**Context commits:** `fa02473` (50 actions) · decision drafted alongside `docs/architecture/`.

## 1. Context

The application's entire interface is **50 Server Actions** in ten `"use server"` seams, plus 3 binary route handlers (ZIP downloads). The contract is uniform and documented (`docs/tutoring/01_API_CONTRACTS.md`): guard-first auth, `{error, fieldErrors}` responses consumed by `useActionState`, framework-enforced Origin/Host binding, encrypted action IDs. Nothing external can call any of it — consumers must compile the repo.

Forces in play:

- **Product:** a private family cockpit; buyers transact off-app (ADR-0001). The family may someday want: a phone shortcut, small automation scripts (weekly listing-sheet generation), marketplace tooling, a way to verify data from outside the app. None of these exist today.
- **Existing strengths to protect:** forms work, 211 tests green, uniform contracts, no client state manager.
- **Known frictions:** action IDs invalidate on deploy (harmless for browsers, fatal for programmatic clients); responses are messages, not error codes; no versioning concept; no pagination.
- **History worth weighing:** the export-gate loophole needed *three* enforcement seams (fix `6a63b82`) precisely because rules lived at the seam. A second adapter multiplies seams — the answer is a shared use-case layer (file `00` §4), whatever transport is chosen.

## 2. Options considered

### Option A — Keep Server Actions only
No new surface. Any future consumer compiles the repo or scrapes pages.
✔ zero work, zero risk. ✘ every external idea is blocked or becomes a hack; the contract stays browser-shaped; nothing stable for scripts; learning value zero.

### Option B — Replace Server Actions with REST
Migrate all 50 actions to route handlers; UI becomes `fetch` + client state.
✔ one transport; "pure" API-first architecture. ✘ **throws away working framework guarantees** (encrypted action IDs, Origin binding, progressive enhancement, `useActionState` ergonomics, body-size handling); 50 rewrites + 211 test adjustments for zero user-visible gain; re-introduces client fetching/caching concerns the architecture deliberately eliminated; CSRF returns as a first-class problem. **Rejected** — the UI is the customer; it is served better by actions.

### Option C — Keep Server Actions for the UI, add REST `/api/v1` for programmatic access ★ recommended
Two adapters, one use-case layer. Phase 3 ships read-only (safe, immediately useful: the family's scripts and verification tooling), Phase 4 adds write with tokens+scopes+idempotency.
✔ UI keeps its superior transport; external consumers get a versioned, curl-able, contract-tested surface; use-case extraction (file `00` §4) gives the architecture its missing layer *and* the API in one move; read-only-first ships value before any risky surface exists. ✘ two transports to document and test (mitigated: one OpenAPI file, shared use-cases); discipline needed so REST never bypasses use-cases.

### Option D — tRPC
Typed RPC end-to-end over route handlers; replace actions with tRPC procedures.
✔ type safety is real. ✘ consumers must be **TypeScript** — that excludes curl, Python, the family's future scripts, and any marketplace/webhook world; it solves a problem this app doesn't have (internal type drift is already solved: tests call the actions, types are shared); a second internal RPC style *alongside* actions would be worse than either alone. Suited to a TS-monorepo client+server product; this isn't one. **Rejected.**

### Option E — GraphQL
One schema, flexible queries.
✔ flexible reads, introspection, one endpoint. ✘ massive over-specification for ~15 resources and 1–2 consumers: resolver layer, N+1 discipline, query-cost limiting, custom caching (its killer feature — granular cache — is hostile to the tag-based cache model Next uses here), auth-per-field complexity. Serverless + GraphQL caching is a known awkward pairing. **Rejected** — would add the most complexity of any option to serve a family.

## 3. Decision matrix

| Criterion | A: actions only | B: REST only | **C: hybrid ★** | D: tRPC | E: GraphQL |
| --- | --- | --- | --- | --- | --- |
| Product fit (family cockpit + showcase) | good | poor for UI | **best — each consumer gets the right transport** | narrow (TS only) | overkill |
| Complexity added | none | very high (50 rewrites) | **moderate (new layer, reused everywhere)** | high | highest |
| Stability of external contract | none exists | good | **good (versioned, additive-only)** | build-coupled | good |
| Versioning story | n/a | mature | **mature (URL major, sunset policy)** | weak | mature but heavy |
| Security surface | status quo | bigger, well-understood | **bigger, well-understood (tokens, scopes)** | cookies/CSRF rethink | field-level authz burden |
| Learning value (stated Owner goal) | none | high | **high, incremental (read-only first)** | moderate | high but costly |
| Future flexibility (marketplace tooling, scripts, mobile) | none | high | **high without betting the UI** | low | high |

## 4. Decision

**Option C.** Concretely:

1. **Server Actions remain the UI's write and read path.** No cockpit form migrates.
2. **`/api/v1` arrives read-only** (Phase 3): tokens + scopes, cursor pagination, problem+json, ETag support — designed fully in file `03`/`04`.
3. **Write endpoints arrive only after** tokens, scopes, idempotency keys and rate limiting exist (Phase 4).
4. **Both adapters delegate to the same use-case layer** (`service.ts` extraction happens *with* Phase 3/4, module by module). REST routes may not import `@/lib/db` directly.
5. **Public showcase data over the API reuses `public-items.ts`' projection** — the privacy wall is code-shared, never duplicated.
6. **Versioning:** URL major (`/v1`); additive changes are minor; breaking changes mean `/v2` coexisting with `/v1` for a documented window. Deprecation = `Deprecation` + `Sunset` headers + CHANGELOG entry, minimum 90-day sunset (family-scale: sunset may be shortened by mutual agreement — the only consumer is the family).

## 5. Consequences

**Positive:** a stable contract for anything the family or their agent dreams up; the architecture gains the use-case layer it was missing; contract tests + OpenAPI lint harden CI; learning value (versioned API design) accrues on a real codebase at low risk.

**Negative / accepted costs:** two transports to keep documented; ~1 extra file per touched module; auth surface grows (tokens need hashing, scopes, revocation — file `05` §5); Phase 4 needs one migration (`ApiToken`, `ApiIdempotencyKey`, `AuditEvent` population).

**Reversal plan:** if the API sees no use after 6 months, freeze Phase 4 (write surface) and keep the read-only v1 — the use-case extraction retains its value regardless. Nothing about Option C forecloses options D or E later; the opposite is not true.

## 6. Links
Depends on: ADR-0001 (not a marketplace — keeps the API private-first), ADR-0003 (one role → scopes, not roles), ADR-0004 (showcase projection reuse).
Detailed by: `docs/architecture/03_API_V1_DESIGN.md`, `docs/architecture/04_OPENAPI.yaml`; security implications in `docs/architecture/05_SECURITY_HARDENING_PLAN.md` §5; phased in `docs/architecture/11_MIGRATION_ROADMAP.md` Phases 3–4.
