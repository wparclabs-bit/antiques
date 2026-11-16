# Ticket: PR 4.1 — the write foundation

Status: done (2026-11-17 — shipped PR 4.1 f2c8f37, deployed, Owner-tested and accepted)
Priority: high (Phase 4 opener)
Source: Phase 4 plan (Owner-approved 2026-11-16); 11_MIGRATION_ROADMAP.md
"Phase 4" tasks 1–3+5; 03_API_V1_DESIGN.md §6/§8/§9/§11

## Why
Write endpoints arrive only after tokens + scopes + idempotency + rate
limiting exist (ADR-0005). Phase 3 shipped tokens/scopes; this PR adds the
machinery no write route may run without: strict JSON bodies, idempotency
replay, per-token rate limits, and TOKEN-actor audit — plus the shared
route guard that retires the 8× duplicated 401 preamble.

## Task
- Migration (expand-only): `ApiIdempotencyKey` model verbatim per 03 §8
  (`@@unique([tokenHash, key])`, `@@index([expiresAt])`) +
  `windowStartedAt`/`windowCount` columns on `ApiToken`. Apply LOCAL first;
  Neon `db:deploy` behind the Owner's pasted URL before deploy.
- `src/lib/api/guard.ts`: one `requireTokenPrincipal`-style guard returning
  `{ requestId, principal }` or a ready 401 problem response; all 8 read
  routes refitted — behaviour byte-identical (contract suites pin it).
- `src/lib/api/body.ts`: strict JSON parse — non-object/unknown fields →
  `422 VALIDATION_FAILED` with `fieldErrors`; size capped (413 on oversize
  JSON per Vercel ingress reality).
- `src/lib/api/idempotency.ts`: optional `Idempotency-Key` (≤128 chars) —
  claim within the mutation's transaction; same key + same request hash →
  replay stored response; same key + different hash → `409
  IDEMPOTENCY_REPLAY_CONFLICT`; unique-constraint is the race guard.
- `src/lib/api/rate-limit.ts`: fixed-window check+count on the ApiToken
  row — 120/min reads, 30/min writes → `429` + `RateLimit-Limit`,
  `RateLimit-Remaining`, `RateLimit-Reset`, `Retry-After`.
- `src/lib/api/audit.ts`: `auditWrite(tx, principal, action, resource,
  before, after, requestId)` — TOKEN actor, same-transaction rule.
- Maintenance cron: purge expired idempotency keys (03 §8).
- Tests first: guard suite (401 shapes unchanged), body suite (strictness),
  idempotency suite (replay / conflict / concurrent-claim loser),
  rate-limit suite (window rollover via row manipulation, header shapes),
  authz-sweep extended with a write-verbs table.

## Acceptance
- [x] `npx prisma migrate deploy` green locally; migration expand-only.
- [x] Double-POST with the same `Idempotency-Key` replays without a second row
      (idempotency suite: replay, conflict, concurrent-claim loser, expiry).
- [x] 31st write in a minute → `429` with the four rate-limit headers; 121st
      read likewise (rate-limit suite; per-kind windows per the 03 §9
      implementation note — read traffic cannot starve the write budget).
- [x] All 8 read routes' suites green unchanged after the guard refactor.
- [x] Full gate green (408/408 at ship time); redocly lint green (03 §9
      amendment dated in place).
## Comments

The family's scripted writes were tested against production
(2026-11-17) and accepted:
**2026-11-17 (Owner): tested and accepted on production — "it's tested and i accepted it."**
