# Ticket: PR 4.2 — catalog writes

Status: done (2026-11-17 — shipped PR 4.2 230e1c0, deployed, Owner-tested and accepted)
Priority: high
Source: Phase 4 plan (Owner-approved 2026-11-16); 03 §4 rows 5–11;
04_OPENAPI.yaml `x-phase: 4` + ItemInput/ItemUpdate schemas

## Why
The catalog is the trunk of the tree: scripts that add pieces or fix
records need the same gates the cockpit enforces, not a second path around
them (ADR-0005: two adapters, one use-case layer).

## Task
- Extraction round 2 (catalog): `createItem` / `updateItem` / `deleteItem` /
  `addPhotos` / `removePhoto` / reorder become write service functions on
  `Principal` (catalog write module); the FormData actions become thin
  adapters. Business rules inherited: completeness gate, export-gate seam 3,
  photo cap 10 (+ cap-race orphan cleanup, upload-before-tx ordering),
  DRAFT-only hard delete with typed-name confirm, ≥1-photo rule.
- Routes (scope `catalog:write`):
  - `POST /v1/items` → 201 + full Item DTO (create DRAFT; `fiftyYearsOld`
    explicit boolean, absent = true; no photos in this op — add via
    `/photos`).
  - `PATCH /v1/items/{id}` → partial ItemUpdate; unknown fields 422;
    state-locked edits refuse (same strings the UI shows); `If-Match`
    precondition → `412 CONFLICT_STATE` on stale; rename regenerates slug.
  - `DELETE /v1/items/{id}` → body `{"confirm": "<exact name>"}`; DRAFT-only.
  - `POST /v1/items/{id}/photos` → multipart; `maxDuration = 60`,
    `runtime = "nodejs"`; 4.5 MB enforced pre-Cloudinary → `413`; cap →
    `422 PHOTO_LIMIT`; `Idempotency-Key` honoured.
  - `PATCH /v1/items/{id}/photos` → `{photoIds: [...]}` full-order reorder.
  - `DELETE /v1/photos/{id}` → live items keep ≥1 photo.
- Every success: 200/201 with the fresh DTO + weak ETag; AuditEvent +
  `revalidateItemPages` in the same transaction; rate limit (write bucket).
- Spec: 04 amended (ops go from "x-phase: 4 planned" to shipped; If-Match +
  412 documented; `GET /v1/items/{id}` now returns the full Item DTO —
  update ItemSummary note); 03 §8 gains the stale-precondition note.
- Tests first: per-route contract/error suites + write service suite
  (gate refusals carry UI message strings; cap race via $transaction spy;
  delete confirm mismatch; If-Match stale → 412).

## Acceptance
- [x] A token with `catalog:write` creates a DRAFT via `POST /v1/items` and
      edits it via `PATCH` (catalog-writes suite, real local DB).
- [x] State-locked edit refusal returns the UI's exact message string
      (completeness-lock test: /must stay complete/).
- [x] Stale `If-Match` → 412 CONFLICT_STATE; missing header → last-write-wins.
- [x] 11th photo → `422 PHOTO_LIMIT`; 5 MB upload → `413` before any
      Cloudinary call (stubbed transport proves the ordering).
- [x] Cockpit actions still green (adapters changed, behaviour pinned by
      the untouched actions suites).
- [x] Full gate green (441/441 at ship time); redocly lint green (04 amended
      in place: 6 ops shipped, If-Match/412, DELETE confirm + 200
      DeletedResult, photos[] multipart, IdempotencyKey removed from
      PATCH/DELETE per 03 §8).
## Comments

The family's scripted writes were tested against production
(2026-11-17) and accepted:
**2026-11-17 (Owner): tested and accepted on production — "it's tested and i accepted it."**
