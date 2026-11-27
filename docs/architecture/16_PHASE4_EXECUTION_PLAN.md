# 16 — Phase 4 Execution Plan: the API v1 Write Surface (Core)

**Date:** 2026-11-16 · **Status:** COMPLETE — shipped 2026-11-17, Owner-accepted on production the same day ("it's tested and i accepted it"; tickets 01–04 all carry acceptance lines). Originally Active (Owner-approved plan 2026-11-16) ·
Implements ADR file `02` (Option C) · Normative wire docs: `03` (§3/§4/§6/§8/§9/§11)
+ `04_OPENAPI.yaml` (`x-phase: 4`) · Scratch: `.scratch/phase-4/`

Phase 3 proved the read-only slice (`15`). This plan executes Phase 4 the
same way — sliced PRs, tests first, the OpenAPI file amended in the PR that
lands each wire — **core only**: 14 of the 20 `x-phase: 4` operations. The
tail (marketplaces, forwarder rates, pricing/showcase settings, social
posts, `POST /v1/exports`) stays parked until a script needs it.

**Owner decisions of record (2026-11-16):** core-first scope; the first
consumer is PowerShell scripts recording **sales & valuations** after
dealer trips — PR 4.3 is the headliner.

## §1 PR breakdown

| PR | Title | Ops | Migration | Notes |
|----|-------|-----|-----------|-------|
| 4.1 | The write foundation | 0 new | `ApiIdempotencyKey` + `ApiToken.windowStartedAt/windowCount` (expand-only) | guard extraction, strict bodies, idempotency, rate limits, TOKEN audit, cron purge; read routes refitted byte-identically |
| 4.2 | Catalog writes | 6 | none | POST/PATCH/DELETE items, POST/PATCH/DELETE photos; If-Match on PATCH; 4.5 MB pre-Cloudinary cap; extraction round 2 (catalog) |
| 4.3 | Lifecycle + money writes | 8 | none | transitions, comparables, valuations, listings, PUT sale; gates inherited; the dealer-trip acceptance flow |
| 4.4 | Settings/social/exports tail | 6 | none | **PARKED** — built when a script needs it |

## §2 The invariants (03 §11/§4 + ADR-0005)

1. Routes → write service functions → the cockpit's own business rules
   (`canTransition`, `missingForCataloged`, `exportGateBlocks`, photo caps,
   money patterns). Routes never import `@/lib/db`.
2. Every write commits one `AuditEvent` (`actorType: TOKEN`) in the **same
   transaction** and runs the shared revalidation helpers.
3. Scopes per 03 §3 — no new scopes; problem codes per 03 §8 — no new codes
   (the one addition: `If-Match` mismatch → `412` carrying
   `CONFLICT_STATE`, recorded in 03 §8 when PR 4.2 lands).
4. Strict JSON bodies: unknown fields → `422`; validators reused from the
   actions' modules via extracted pure `parseX` functions (no zod).

## §3 Migration choreography

PR 4.1's migration applies LOCAL first (`prisma migrate dev`-equivalent via
the vitest global setup path); before deploy the Owner pastes the Neon
pooled URL for `DATABASE_URL="<pooled>" npm run db:deploy` (Batch A
choreography, `14` §2). Expand-only; no backfill needed.

## §4 Acceptance (per 11, adapted to the core)

- The full shipped surface green against tests (`04` operations marked
  shipped as they land; parked ops keep `x-phase: 4`).
- Double-POST with the same `Idempotency-Key` replays without a second row.
- Rate-limit headers present; 31st write in a minute → `429`.
- A write without the scope returns the documented `403`; gate refusals
  return `GATE_EXPORT_BLOCKED` with the family's message strings.
- The dealer-trip PowerShell flow runs end to end (Owner's live smoke).

## §5 Out of scope (this round; recorded, not built)

Token management over the API, async exports, webhooks, read auditing,
multi-tenancy (never for this product), Phase 5 items (signed Cloudinary
delivery, TOTP, CSP — separate plan).
