# Ticket: PR 4.3 — lifecycle + money writes (the headliner)

Status: done (2026-11-17 — shipped PR 4.3 e56fe8d, deployed, Owner-tested and accepted)
Priority: high — the Owner's first scripted flow lives here (dealer-trip
recording: sales & valuations)
Source: Phase 4 plan (Owner-approved 2026-11-16); 03 §4 rows 12–22;
03 §3 scope matrix (money writes under `catalog:write`)

## Why
After a dealer trip the family records what happened: sold piece, price
range set, evidence logged, listing opened/closed. Today that is six form
sessions in the cockpit; the goal is one PowerShell loop. The state machine
and the SKBCB export gate must be inherited from the actions layer, never
re-implemented — a scripted path that bypassed the gate would be a real
compliance hole.

## Task
- Extraction round 2 (lifecycle/listings/sales/valuation): write service
  functions on `Principal`; actions become adapters. Inherited:
  `canTransition`, LISTED-requires-ACTIVE-listing + export gate,
  listing-activation gate (seam 1), `Sale.itemId @unique` as the sale
  idempotency mechanism, RESERVED→SOLD move + LifecycleEvent + AuditEvent
  in one tx, append-only valuation/comparable history, currency forced by
  marketplace region.
- Routes (scope `catalog:write`; no `Idempotency-Key` needed on PUT sale):
  - `POST /v1/items/{id}/transitions` `{target}` → LISTED/RESERVED/SHIPPED
    (SOLD reroutes to the sale path with a helpful detail; CATALOGED
    reroutes to the completeness gate) → gate refusal `409
    GATE_EXPORT_BLOCKED` with the family's message string.
  - `POST /v1/items/{id}/comparables` · `DELETE /v1/comparables/{id}`
  - `POST /v1/items/{id}/valuations` (max ≥ min; currency allowlist)
  - `POST /v1/items/{id}/listings` (PLANNED) · `PATCH /v1/listings/{id}`
    (price on PLANNED; `ACTIVATE`/`END`; international activation → gate)
  - `PUT /v1/items/{id}/sale` (money `amount`/`currency` + soldOn;
    second PUT → `409 CONFLICT_STATE`; state ∈ {RESERVED, SOLD, SHIPPED}).
- Success shapes: 200/201 with the fresh read DTOs (flat money wire per 04
  — `price`/`currency` numbers-or-strings per the amended schema, never a
  Money ref), weak ETags; rate limit (write bucket); AuditEvent everywhere.
- Tests first: transition matrix (every legal + illegal successor, gate
  refusal carries SKBCB message), sale idempotency (unique race via
  $transaction spy → exactly one Sale, zero audit rows on the loser),
  listing activation gates, valuation/comparable validation (money regex,
  future dates), full dealer-trip integration test walking the Owner's
  PowerShell flow end to end.

## Acceptance
- [x] The dealer-trip flow runs end to end against the local DB suite:
      PUT sale on a RESERVED piece → visible on `GET /v1/sales` → piece SOLD →
      POST valuation (setByName = the token's name) → POST comparable →
      close the listing — four TOKEN audit rows in order.
- [x] Double-PUT sale → `409 CONFLICT_STATE`, exactly one Sale row, loser's
      audit row rolled back (pre-check AND P2002-race paths both proven).
- [x] Transitions on an uncertified 50+ piece → `409 GATE_EXPORT_BLOCKED`
      (new GateExportBlockedError so the pre-named code carries the
      cockpit's exact string; listing activation refuses identically).
- [x] Currency forced by marketplace region (no client override) — IDR
      domestic, the FX setting's currency international.
- [x] Full gate green (478/478 at ship time); redocly lint green; 04
      amended: 7 ops shipped, Sale/Valuation/Listing/Comparable schemas
      flattened to the price-number wire, Valuation gains setByName/setAt
      (setByLabel attribution migration), ComparableInput.source cap 200.
## Comments

The family's scripted writes were tested against production
(2026-11-17) and accepted:
**2026-11-17 (Owner): tested and accepted on production — "it's tested and i accepted it."**
