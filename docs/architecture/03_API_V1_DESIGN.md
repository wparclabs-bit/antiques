# 03 — REST API v1 Design

**Status:** SHIPPED — Phase 3 (reads) and Phase 4 (writes) executed 2026-11-14→17; Owner-accepted on production 2026-11-17 ("it's tested and i accepted it"). Original line: Proposed (2026-11-06) · Implements ADR file `02` (Option C) · Machine-readable twin: `04_OPENAPI.yaml`.
**Phasing:** §1–§8 (everything read) = Phase 3 — **DONE**. §9–§11 (writes, idempotency, rate limits) = Phase 4 — **DONE**.

## 1. Base URL & conventions

```
https://antiques-nine.vercel.app/api/v1
```

- All JSON; UTF-8; dates ISO 8601 UTC (`2026-11-06T09:30:00Z`); money as `{ "amount": "1200.00", "currency": "USD" }` (string decimals — never floats), family-finance money as `"amountIdr": 12500000` (integer rupiah), matching the DB's two money disciplines.
- IDs are the existing cuids; item slugs are stable addresses but **`id` is the path key everywhere** (slugs resolve via `GET /v1/showcase/pieces/{slug}` only).
- State names and enums mirror the Prisma enums verbatim (`DRAFT`, `CATALOGED`, `LISTED`, `RESERVED`, `SOLD`, `SHIPPED`, …) — one vocabulary, zero mapping bugs.

## 2. Auth model

| Aspect | Decision |
| --- | --- |
| Scheme | `Authorization: Bearer antq_v1_<32 hex>` tokens, minted in **Cockpit → Settings → API tokens** (family-only UI), never over the API itself |
| Storage | DB stores **SHA-256 hash only** + 6-char prefix for display; row: `id, name, prefix, tokenHash, scopes[], expiresAt?, lastUsedAt, revokedAt?` |
| Lifetime | Default 1 year, revocable anytime; revocation takes effect immediately (hash lookup per request) |
| Scopes | `catalog:read` · `catalog:write` · `finance:read` · `settings:write` · `export:run` (see §4 matrix) |
| Errors | Missing/invalid → `401 problem+json` `code: UNAUTHENTICATED`; valid token, missing scope → `403` `code: FORBIDDEN` |
| Notes | Tokens are hashed like session tokens (same pattern as `session.ts`); every token request logs `lastUsedAt`; **no token ever appears in logs** (redaction list, file `06`) |

## 3. Scopes → resources

| Resource family | Read scope | Write scope | Finance note |
| --- | --- | --- | --- |
| Items (names, stories, states, photos, attributes) | `catalog:read` | `catalog:write` | finance fields stripped unless `finance:read` |
| Comparables, Valuations, Sales, cost basis | `finance:read` | `catalog:write` (sales/valuations) | **confidential class** — never public |
| Listings, Marketplaces | `catalog:read` | `catalog:write` | |
| Forwarder rates, Pricing settings | `catalog:read` | `settings:write` | |
| Showcase settings, social platforms | `catalog:read` | `settings:write` | |
| Social posts | `catalog:read` | `catalog:write` | |
| Exports (ZIP) | — | `export:run` | |
| Showcase (public projection) | none — public | — | privacy wall enforced by shared projection |

**Finance stripping rule:** a token without `finance:read` receives Item/Listing/Sale DTOs with finance fields **omitted** (`costBasisIdr`, sale amounts, valuation ranges) and a deterministic `_omitted: ["finance"]` marker. Endpoints whose *entire body* is finance (`/comparables`, `/valuations`, `/sales`) answer `403 FORBIDDEN` instead.

## 4. Resource naming & endpoint list

Plural kebab-case nouns; no verbs except one deliberate exception (`/transitions` — it *is* the lifecycle concept, `GLOSSARY.md`-aligned). ✻ = Phase 3, ✻✻ = Phase 4.

| # | Endpoint | Purpose (maps to existing action) |
| --- | --- | --- |
| **Showcase (public, no token)** | | |
| 1 ✻ | `GET /v1/showcase` | Landing payload: settings + top picks + category ledger counts (mirror of the `showcase` tag cache) |
| 2 ✻ | `GET /v1/showcase/pieces/{slug}` | Public piece record via `public-items.ts` projection |
| **Items** | | |
| 3 ✻ | `GET /v1/items` | Filter/sort/paginate catalog list (mirrors `ItemListItem`) |
| 4 ✻ | `GET /v1/items/{id}` | Item detail (mirrors `ItemDetail` + SKBCB status) |
| 5 ✻✻ | `POST /v1/items` | Create draft |
| 6 ✻✻ | `PATCH /v1/items/{id}` | Edit draft fields (refuses state-locked edits, same as action) |
| 7 ✻✻ | `DELETE /v1/items/{id}` | Hard-delete **drafts only** (mirrors Owner-only Delete Item) |
| **Photos** | | |
| 8 ✻ | `GET /v1/items/{id}/photos` | Ordered photo list with delivery URLs |
| 9 ✻✻ | `POST /v1/items/{id}/photos` | Multipart upload (4.5 MB API cap — Vercel ingress limit, see §7 note; the cockpit's 12 MB action cap does not apply here) |
| 10 ✻✻ | `PATCH /v1/items/{id}/photos` | Reorder `{photoIds: [...]}` (position update) |
| 11 ✻✻ | `DELETE /v1/photos/{id}` | Remove photo |
| **Lifecycle** | | |
| 12 ✻✻ | `POST /v1/items/{id}/transitions` | Body `{target: "CATALOGED"}` — one-successor machine + export gate; `409 GATE_EXPORT_BLOCKED` carries the SKBCB message |
| **Comparables** | | |
| 13 ✻ | `GET /v1/items/{id}/comparables` | Evidence list |
| 14 ✻✻ | `POST /v1/items/{id}/comparables` | Record evidence |
| 15 ✻✻ | `DELETE /v1/comparables/{id}` | Remove evidence |
| **Valuations** | | |
| 16 ✻ | `GET /v1/items/{id}/valuations` | Append-only history |
| 17 ✻✻ | `POST /v1/items/{id}/valuations` | Set new range (no PATCH/DELETE — history is the table) |
| **Listings** | | |
| 18 ✻ | `GET /v1/items/{id}/listings` | Offers for one item |
| 19 ✻✻ | `POST /v1/items/{id}/listings` | Create PLANNED listing |
| 20 ✻✻ | `PATCH /v1/listings/{id}` | Price edit (PLANNED) / status move (`ACTIVATE`, `END`); international activation hits the gate → `409` |
| **Sales** | | |
| 21 ✻ | `GET /v1/sales` | Sold ledger across items (filter: marketplace, date range) |
| 22 ✻✻ | `PUT /v1/items/{id}/sale` | Record the sale (1:1; second PUT = `409 CONFLICT_STATE`, not a replay — the sale exists, see §8) |
| **Marketplaces** | | |
| 23 ✻ | `GET /v1/marketplaces` | Channels incl. region + fee % |
| 24 ✻✻ | `POST /v1/marketplaces` | Add channel |
| 25 ✻✻ | `PATCH /v1/marketplaces/{id}` | Edit fee % / name |
| **Forwarder rates** | | |
| 26 ✻ | `GET /v1/forwarder-rates` | The editable rates table |
| 27 ✻✻ | `PUT /v1/forwarder-rates` | Upsert by `{forwarder, zone}` (natural key) |
| **Settings (singletons)** | | |
| 28 ✻ | `GET /v1/pricing-settings` | Margin % + FX pair |
| 29 ✻✻ | `PUT /v1/pricing-settings` | Replace margin/FX (idempotent by nature) |
| 30 ✻ | `GET /v1/showcase-settings` | Collection name/taglines/WhatsApp/hero |
| 31 ✻✻ | `PUT /v1/showcase-settings` | Replace; triggers the same `revalidateShowcaseAndSettings()` the action runs |
| **Social** | | |
| 32 ✻ | `GET /v1/items/{id}/social-posts` | Posting log for one item |
| 33 ✻✻ | `POST /v1/items/{id}/social-posts` | Log a post |
| 34 ✻ | `GET /v1/social-platforms` | Picker list |
| **Exports** | | |
| 35 ✻✻ | `POST /v1/exports` | `{kind: "photos-zip"|"listing-kit", itemIds: [...]}` → `200 application/zip` (sync; see §7). Requires `export:run`. |

**Deliberately absent from v1:** user/session management (Settings UI only), research data (family-only page, gitignored sources), backup triggering (`npm run backup` stays a PC tool — serverless time limits), anything reading `AuditEvent` (Phase 6 consideration).

## 5. Request/response DTOs

DTO shapes mirror the existing action return types (single source of truth stays the DB); the OpenAPI file is the normative schema. Three examples to fix conventions:

```jsonc
// GET /v1/items/{id}  (token has catalog:read + finance:read)
{
  "id": "cmhx…", "name": "Lemari Kayu Jati", "nameAlt": "Teak Wardrobe",
  "category": "CABINETS_STORAGE", "state": "LISTED",
  "fiftyYearsOld": true, "slug": "lemari-kayu-jati",
  "conditionNotes": "…", "provenance": "…", "provenanceAlt": "…",
  "attributes": { "wood": "Teak", "dimensions": "120×45×180", "unit": "cm" },
  "costBasisIdr": 4500000, "skbcb": { "cleared": true, "hasScan": true },
  "photoCount": 6, "topRank": null,
  "createdAt": "2026-10-20T02:11:44Z", "updatedAt": "2026-11-04T13:02:10Z"
}
// without finance:read: costBasisIdr omitted + "_omitted": ["finance"], skbcb still present
// (gate state is compliance data, not finance)

// GET /v1/items?state=LISTED&sort=updatedAt:desc&limit=2
{
  "data": [ /* ItemListItem[] */ ],
  "meta": { "nextCursor": "eyJpZCI6ImNt…", "hasMore": true, "limit": 2 }
}

// POST /v1/items/{id}/transitions  →  409
{ "type": "https://antiques-nine.vercel.app/problems/gate-export-blocked",
  "title": "Export clearance required", "status": 409,
  "code": "GATE_EXPORT_BLOCKED",
  "detail": "A 50+ year item cannot be listed internationally until the SKBCB certificate number and scan are recorded.",
  "instance": "/api/v1/items/cmhx…/transitions", "requestId": "req_9f2c…" }
```

## 6. Validation rules

- **Reuse, don't duplicate:** bodies are validated by the same modules the actions use (`catalog/validation.ts`, `categories.ts` templates, lifecycle `canTransition`). REST adds only envelope validation (required fields present, types JSON-correct) → `422 VALIDATION_FAILED` with `fieldErrors` in the problem's `errors` array; policy violations (missing story for `CATALOGED`, gate, photo limit `MAX_PHOTOS_PER_ITEM`) come back `409`/`422` from the use-case with the *same message strings* the UI shows.
- Money: `amount` matches `Decimal(12,2)` (regex `^\d{1,10}(\.\d{1,2})?$`); `amountIdr` integer ≥ 0; currency from an allowlist (`IDR,USD,EUR,GBP` — current usage).
- Dates: ISO 8601; `soldOn`/`postedOn` may not be in the future.
- Unknown fields: rejected (`422`) in Phase 4 — strict bodies keep the contract honest.

## 7. Pagination · filtering · sorting · exports

- **Pagination:** opaque cursor = base64url of `{id, createdAt}` of the last row; `limit` default 50, max 100 (`422` above). Postgres keyset on the resource's stable sort key — no OFFSET (drifts under inserts). Cursors expire never (they're just keysets); `hasMore: false` ends the walk.
- **Filtering:** allowlisted per resource, validated `422` otherwise: items → `state, category, fiftyYearsOld, q` (name/story contains); sales → `marketplaceId, soldOnFrom, soldOnTo`; listings → `status, region`; social posts → `platform`. Everything else is `422` — no silent ignoring.
- **Sorting:** `sort=<field>:<asc|desc>`, allowlisted (`createdAt, updatedAt, soldOn, price`, resource-specific); default `createdAt:desc`. Non-allowlisted sort → `422`.
- **Exports stay synchronous** at family scale (≤ tens of items, current kits are MBs): `POST /v1/exports` streams `application/zip` with `Content-Disposition` `<piece>.zip` naming identical to the cockpit. Size cap: 25 items per request (`422`); server-side 60 s deadline → `504` with a narrower-ids hint. A job-based `202` API is the Phase-6 alternative if kits grow — noted in `07` §6, not built.

**Vercel limits (Phase 4 implementation note):** the multipart/streaming handlers — `POST /v1/items/{id}/photos` and `POST /v1/exports` — must declare their budget explicitly instead of trusting platform defaults: `export const maxDuration = 60` and `export const runtime = "nodejs"` as Next.js route segment configs (the serverless default is ~10 s; Hobby's ceiling is 60 s — the 60 s export deadline and the Cloudinary per-asset timeouts in file `07` §1 already assume it). The body-size side **cannot** be configured away: the 4.5 MB serverless ingress cap is a Vercel platform limit no `vercel.json` setting raises. The API photo-upload cap is therefore **4.5 MB** — lower than the cockpit's 12 MB Server-Action cap (`next.config.ts` raises only the action path) — and the handler must enforce it explicitly with `413 PAYLOAD_TOO_LARGE` *before* touching Cloudinary, pointing API consumers at the client-side downscale guidance (an established repo pattern). Recorded as a deliberate UI/API asymmetry: UI uploads ≤ 12 MB, API uploads ≤ 4.5 MB.

## 8. Error model & idempotency

**Errors:** RFC 9457 `application/problem+json`, fields `type, title, status, code, detail, instance, requestId` + `errors[]` (field errors) where relevant. Codes: `UNAUTHENTICATED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` 404 · `VALIDATION_FAILED` 422 · `CONFLICT_STATE` 409 (lifecycle/sale/listing-order violations) · `GATE_EXPORT_BLOCKED` 409 · `PHOTO_LIMIT` 422 · `PAYLOAD_TOO_LARGE` 413 · `RATE_LIMITED` 429 · `IDEMPOTENCY_REPLAY_CONFLICT` 409 · `INTERNAL` 500. Every 5xx logs with `requestId` and returns it — one grep from a family complaint to the cause.

**Idempotency policy:** unsafe creates/moves (`POST /items`, `/photos`, `/transitions`, `/listings`, `/comparables`, `/valuations`, `/social-posts`, `/exports`; not `PUT` singletons/rates, which are naturally idempotent) accept an optional `Idempotency-Key` (client-generated, ≤ 128 chars). Phase 4 stores `{key, tokenHash, requestHash, status, responseBody}` for 24 h: same key + same hash → replay stored response; same key + different body → `409 IDEMPOTENCY_REPLAY_CONFLICT`. Storage table is purged daily by the maintenance cron. `PUT /v1/items/{id}/sale` needs no key — the DB's `itemId @unique` is the idempotency mechanism.

**Storage shape (Phase 4 migration — indexes are part of the spec, not an afterthought):** `ApiIdempotencyKey` is indexed for its exactly two access patterns — the per-request replay probe and the cron purge:

```prisma
model ApiIdempotencyKey {
  id           String   @id @default(cuid())
  tokenHash    String   // SHA-256 of the calling token (same discipline as sessions)
  key          String
  requestHash  String
  status       Int
  responseBody Bytes?   // stored only for replayable successes
  expiresAt    DateTime
  createdAt    DateTime @default(now())

  @@unique([tokenHash, key]) // replay lookup: one indexed probe per request; uniqueness is also the race guard
  @@index([expiresAt])       // daily maintenance cron purge
}
```

The `@@unique([tokenHash, key])` does double duty: fast lookup *and* the DB-level guarantee that two concurrent requests can't both claim a key (the loser gets the conflict path, never a duplicate). Without `@@index([expiresAt])` the cron purge degrades into a full-table scan every day — trivial today, pointless forever after.

## 9. Rate limiting policy

Phase 4: **per-token fixed-window counters in Postgres** on the `ApiToken` row (`windowStartedAt`, `windowCount`) — correct on serverless where in-memory counters are per-instance fiction. Limits: **120 req/min** for reads, **30 req/min** for writes; exceeded → `429` with `RateLimit-*, Retry-After`. DB-counter cost is negligible at family traffic (single-digit tokens). Upgrade path (Phase 6/SaaS only): Upstash/Redis edge limiter — recorded, not built. Unauthenticated `/v1/showcase` endpoints share the CDN cache and get Vercel's platform limits only.

> **Implemented 2026-11-16 (PR 4.1):** the single-window sketch ships as **per-kind windows** (`readWindowStartedAt`/`readWindowCount`, `writeWindowStartedAt`/`writeWindowCount`) — counting 120/min read traffic against a 30/min write budget would starve a scripted write run mid-flow. Limits, 429 semantics and headers unchanged.

## 10. Caching, ETag, versioning, deprecation

- **Caching:** authed reads `Cache-Control: private, no-store` (cockpit-never-cached principle extended to the API). Public `/v1/showcase*` = `s-maxage=60, stale-while-revalidate=300` and participates in the same `showcase` tag semantics — a cockpit mutation that revalidates the tag revalidates the API cache too (one cache truth).
- **ETag:** item detail (`GET /items/{id}`) carries a **weak ETag** derived from the row's `updatedAt` (and the finance-strip profile — ETags must not leak stripped data via 304). `If-None-Match` → `304` empty body. `GET /v1/showcase/pieces/{slug}` derives from `updatedAt` + `state`.
- **ETag cost caveat (strict, collections):** for collection endpoints (`GET /v1/items`, `GET /v1/sales`), ETag generation **MUST NOT** trigger an extra database aggregation query (like `SELECT MAX(updated_at), COUNT(*)` over the whole table) on every read. Collection ETags are derived either from the **paginated result set itself** (hash over the returned rows' `updatedAt` + the cursor) or from a **cached metadata row** — never a second aggregate query. The aggregate pattern scales perversely with archive growth and doubles the DB work of every cache-hit-turned-miss; at family scale it is also simply wasted latency on each read.
- **Versioning:** URL major only. Additive (new optional fields, new endpoints) is not a version bump; removing/renaming/re-typing anything is `/v2` territory.
- **Deprecation:** mark response `Deprecation: true` + `Sunset: <date>` (≥ 90 days), CHANGELOG entry, README note; the only consumer is the family — but the discipline is the point.

## 11. Audit logging policy

Every **write** endpoint (Phase 4) writes one `AuditEvent` row in the same transaction as the mutation: `actorType: TOKEN, actorId: <token row id>, action: "item.transition", resource: "Item:<id>", before/after` (JSON diff), `requestId`, `ip`. Token writes are audited *differently from UI actions* only in `actorType` — one audit stream, two actor kinds (file `06` §5). Read endpoints are not audited (log line only) — family scale doesn't need read-audit theater.

## 12. UNKNOWN / ASSUMPTION

- ASSUMPTION: Vercel route handlers can stream the ZIP responses identically to the existing cockpit route handlers (same code path reused — verify in Phase 4 spike, 1 h).
- UNKNOWN: whether the family ever wants `POST /v1/exports` to be async; parked per §7.
