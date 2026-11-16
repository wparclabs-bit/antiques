# Phase 4 — API v1 write surface (core)

**Status:** ready-for-agent
**Date:** 2026-11-16
**Owner decisions of record (2026-11-16):**

1. **Scope: core first (PR 4.1–4.3)** — 14 of the 20 `x-phase: 4` operations.
   The tail (marketplaces, forwarder rates, pricing/showcase settings, social
   posts, `POST /v1/exports`) stays parked until a script actually needs it —
   the ADR-0005 build-only-what-gets-used spirit.
2. **First consumer: PowerShell scripts recording sales & valuations after
   dealer trips.** The lifecycle/money slice (PR 4.3) gets the most care and
   supplies the acceptance examples.

The normative wire contract is `docs/architecture/03_API_V1_DESIGN.md`
(§3 scope matrix, §4 endpoint list, §6 validation, §8 idempotency, §9 rate
limits, §11 audit) and `docs/architecture/04_OPENAPI.yaml` (`x-phase: 4`
operations + `ItemInput`/`ItemUpdate` schemas). This spec records only what
Phase 4 decides *beyond* those docs; execution plan:
`docs/architecture/16_PHASE4_EXECUTION_PLAN.md`.

## Beyond 03/04 — the three additions

1. **`If-Match` on `PATCH /v1/items/{id}`** (Owner-approved plan amendment,
   2026-11-16): the detail route's existing weak ETag (from `updatedAt`)
   becomes an optimistic-concurrency precondition. A `PATCH` whose
   `If-Match` does not match the row's current ETag → **`412` with the
   existing `CONFLICT_STATE` code** (detail: "the piece changed since you
   read it — GET it again and re-apply your edit"). 03 §8's code table is
   amended to note `CONFLICT_STATE` also covers stale preconditions; the
   closed code union itself does not grow. Missing `If-Match` header =
   last-write-wins (family scale, one writer at a time in practice).
2. **`DELETE /v1/items/{id}` carries the typed-name confirm** in the JSON
   body (`{"confirm": "<exact item name>"}`), mirroring the cockpit's
   Owner-only Delete Item guard server-side.
3. **JSON `fiftyYearsOld` is an explicit boolean** — the FormData checkbox
   quirk (absent = true) does NOT carry into JSON; an absent field on
   create defaults `true` (matching the domain default), on PATCH only a
   present boolean edits it.

## Non-goals (this round)

- No new scopes, no new error codes, no zod, no token management over the
  API (mint/revoke stay cockpit-only).
- PR 4.4 tail parked (see plan doc). No async exports, no webhooks (Phase 6).

## The reuse invariant (never broken)

Routes → write service functions → the same business rules the cockpit
actions run: `canTransition`, `missingForCataloged`, `exportGateBlocks`,
`MAX_PHOTOS_PER_ITEM`, `MONEY_PATTERN`, `FUTURE_DATE_SLACK_MS`. FormData
actions become thin adapters over the same functions (extraction round 2).
Routes never import `@/lib/db`. Every write commits its `AuditEvent`
(`actorType: TOKEN`) in the same transaction and calls the shared
revalidation helpers.
