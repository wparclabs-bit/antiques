# Ticket: PR 4.4 — the settings/social/exports tail

Status: done (2026-11-17 — shipped PR 4.4 28b6d55, deployed, Owner-tested and accepted)
Priority: medium (the parked tail, unlocked by the Owner 2026-11-17:
"Continue to Phase 4.4")
Source: Phase 4 plan; 03 §4 rows 24–35; 03 §7 (the export route's budget
rules and the streaming spike)

## Why
The Phase 4 core (4.1–4.3) ships the record-keeping writes. The tail
completes the ✻✻ surface: channels and rates maintenance, the showcase
identity, the posting log, and the ZIP export route — the last two scopes
(`settings:write`, `export:run`) finally have consumers.

## Task
- `shipping/write-service.ts`: `createMarketplace` (unique name, region
  enum, fee ≤99 with the floor-division guard, fee optional→0 like the
  form) + `updateMarketplaceChannel` (name/fee only — the region decides
  the listing currency rule and is set once, never updated) +
  `upsertForwarderRate` (natural key {forwarder, zone}: missing forwarder
  or zone is created, an existing row is edited — the three cockpit rate
  actions folded into one idempotent PUT). The IDR/percent/note parsers
  move to a plain `shipping/parse.ts` module so both adapters share them
  ("use server" files may only export async functions).
- `showcase/write-service.ts`: `updateShowcaseProfile` (collection name 80,
  tagline 160, the alt pair, the WhatsApp digits rule) — the same upsert +
  `revalidateShowcaseAndSettings()` the action runs. The hero is NOT on
  the wire (04's input schema has no hero — uploads stay a cockpit flow).
- `social/write-service.ts`: `recordPostingLog` (platform ≤60, the 14-hour
  future slack, the link rules, notes ≤200) — scope `catalog:write` per
  the matrix.
- `export/api-export.ts`: `buildItemsExport` — kind `photos-zip` (one
  folder per piece in the BACKUP naming: `<slug>/<slug>-N.<ext>`) and
  kind `listing-kit` (per piece: the most recent non-ENDED listing's
  package text + photos, via the pure draft builders — no session gate in
  the path). Cap 25 items (422); a 50 s soft deadline between items →
  `ExportDeadlineError` → 504; nothing exportable → null (404), never an
  empty zip. Scope `export:run`. kit.ts drops its internal requireUser —
  the cockpit routes gate, the API route scopes.
- Routes: POST `/marketplaces` (Idempotency-Key), PATCH `/marketplaces/{id}`,
  PUT `/forwarder-rates` (idempotent by natural key — no key), PUT
  `/pricing-settings`, PUT `/showcase-settings`, POST
  `/items/{id}/social-posts` (Idempotency-Key), POST `/exports` (no key —
  repeated calls rebuild the archive, per 04's own description).
- 04 amendments: maxLengths aligned to the cockpit rules (marketplace name
  60, showcase name 80 / tagline 160, pricing margin ≤1000 via the
  3-digit pattern, FX ≤9 digits), the export's IdempotencyKey parameter
  removed (contradicted the description), the bundle naming recorded.

## Acceptance
- [x] A `settings:write` token adds a marketplace, edits its fee, and
      upserts a forwarder rate (create-then-edit proven in one flow).
- [x] Region is immutable via the API; a duplicate name refuses with the
      cockpit's string; fee ≥100 refuses (floor-division guard).
- [x] A `settings:write` token replaces the showcase profile and the
      public cache revalidates (revalidateShowcaseAndSettings called).
- [x] A `catalog:write` token logs a posting; a future date refuses.
- [x] An `export:run` token gets a real ZIP: photos-zip bundles per-piece
      folders in the backup naming; ≤25 items; a draft-only selection is
      404 (never an empty zip); a non-holder is 403.
- [x] Full gate green incl. local `next build`; redocly lint green.
## Comments

The family's scripted writes were tested against production
(2026-11-17) and accepted:
**2026-11-17 (Owner): tested and accepted on production — "it's tested and i accepted it."**
