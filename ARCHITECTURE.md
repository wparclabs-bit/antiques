# Architecture — Antiques

Blueprint for senior engineers. Everything here is derived from the code in this repository (`prisma/schema.prisma`, `src/lib/**`, `src/app/**`, `next.config.ts`, `vitest.config.ts`, `docs/adr/`).

## 1. System Overview

**Pattern: modular monolith, server-centric, deployed as a single Next.js application on Vercel.** There is no client state manager and no queue. The domain lives in `src/lib/**` as plain TypeScript modules; the cockpit reaches them through `"use server"` Server Actions, and since ADR-0005 family scripts reach the *same use-case layer* through the REST API (`/api/v1`). React client components exist only for form interactivity and small toggles.

Three sharply separated surfaces in one deployment:

| Surface | Routes | Access | Caching |
| --- | --- | --- | --- |
| **Public Showcase** | `src/app/(showcase)/` — `/`, `/category/<slug>`, `/piece/<slug>` | none | edge-cached under the `showcase` tag (`"use cache"`, 60 s revalidate / 5 min expire); busted by cockpit mutations |
| **Owner Cockpit** | `src/app/family/**` | session cookie | never cached; every page/action opens `connection()` (dynamic) and reads per request |
| **REST API** | `src/app/api/v1/**` (ADR-0005) | bearer token (`antq_v1_…`, SHA-256-hashed at rest, scoped) | never cached; per-kind rate limits (120 reads / 30 writes per minute) |
| **Cron + health** | `/api/cron/maintenance` (03:00 daily, secret-gated), `/api/cron/backup-report`, `/api/health` (public) | secret / none | — |

Governing decisions (from `docs/adr/`):

- **ADR-0001** — a seller's cockpit, not a marketplace platform; buyers transact off-app (eBay, Etsy, Tokopedia) and the app records everything around that.
- **ADR-0002** — export-compliance gate: a 50+ year Item cannot be offered internationally until the SKBCB certificate number and scan are both recorded (the pair is treated as one gate).
- **ADR-0003** — one role only. Every account is an **Owner** with full rights; authentication alone gates the app. The former Cataloger role was removed.
- **ADR-0004** — the public Showcase is a separate landing surface reading Items only through the privacy wall (`src/lib/showcase/public-items.ts`).
- **ADR-0005** — REST API v1: read-first, then the write surface; Server Actions stay the UI path. One use-case layer (`write-service.ts` per write domain), two thin adapters (actions for forms, routes for scripts).

**Key architectural rules enforced in code**

1. **One use-case layer, two adapters.** Every write domain keeps its business rules once in `write-service.ts` (`src/lib/catalog/`, `lifecycle/`, `sales/`, `listings/`, `shipping/`, `showcase/`, `social/`); the `"use server"` actions and the `/api/v1` route handlers are thin adapters over it — no second path around the rules. Reads for the API are projected in `src/lib/showcase/service.ts` / `src/lib/catalog/service.ts` (finance stripping applied at the wire).
2. **The public wall.** Everything outside `/family` reads Items *only* through `public-items.ts`. Its `select` projection *is* the privacy guarantee: cost basis, SKBCB data, valuations, comparables, listings, sales and lifecycle history are never fetched, not merely hidden.
3. **Category templates are a single source** (`src/lib/catalog/categories.ts`): the same `CATEGORY_TEMPLATES` drive the entry form, server-side validation, and detail rendering, so the three cannot drift.
4. **The lifecycle is a state machine** (`src/lib/lifecycle/lifecycle.ts`): each state has exactly one successor; `canTransition` gates every move; the *same write* that moves an Item writes its `LifecycleEvent` history, so the log cannot drift from the state it explains.
5. **Pure math beside the seam.** Shipping estimates and the price floor (`src/lib/shipping/estimates.ts`, `src/lib/listings/floors.ts`) do no DB or auth work — the action loads rows and calls them.
6. **Invalidation is spelled once** (`src/lib/revalidate.ts`): every Item-touching mutation — from a form save *or* a token write — calls `revalidateItemPages(itemId)` (item page + `/family` + `/family/clearance` + the `showcase` tag); Showcase Settings writes call `revalidateShowcaseAndSettings()`.
7. **Every write names its actor.** Cockpit writes audit under the signed-in **User**; API writes audit under the token's name — one `AuditEvent` row inside the same transaction as the change, so the log cannot drift.
8. **API writes are safe-by-construction**: strict JSON bodies (unknown fields → 422), optional `Idempotency-Key` replay (same key+body replays the stored answer, same key+different body → 409), per-token per-kind rate windows, `If-Match`/ETag stale checks (412) on item edits, and RFC 9457 `problem+json` errors carrying a `requestId` echoed by `X-Request-Id`.

## 2. Database Schema & Data Models

PostgreSQL via Prisma 7 (driver-adapter mode; client generated to `src/generated/prisma`). 19 models, 6 enums. Money is `Decimal(12,2)` in a per-row `currency` for marketplace-facing amounts (marketplaces pay in 2-dp currencies) and whole-IDR `Int` for family finance (cost basis, forwarder rates). `attributes` is schemaless `Json` shaped by the category template.

### Entities

| Model | PK | Purpose / notable columns | Relationships |
| --- | --- | --- | --- |
| `User` | `id` cuid | One role (Owner): `email @unique`, `name`, `passwordHash` (`scrypt2$` format, N=2^16 — legacy `scrypt$` hashes upgrade transparently at next sign-in), sign-in lockout (`failedSignIns`, `lockedUntil`) | 1→N `Session`, 1→N `Valuation` (as `setBy`) |
| `Session` | `id` = SHA-256 **of** the cookie token | `userId` FK, `expiresAt` (30 days) | N→1 `User` (cascade) |
| `ApiToken` | `id` cuid | Scripted access (ADR-0005): `name`, `tokenHash` (SHA-256 of the shown-once plaintext), `prefix` (display), `scopes String[]`, `lastUsedAt`, `expiresAt?`, `revokedAt?` | N→1 `User`; 1→N `ApiIdempotencyKey`, `AuditEvent` (by prefix) |
| `ApiIdempotencyKey` | `id` cuid | Replay ledger: `@@unique([tokenHash, key])`, `requestHash`, stored `response*`, `expiresAt` (24 h TTL, GC'd by the cron) | N→1 `ApiToken` (logical via `tokenHash`) |
| `AuditEvent` | `id` cuid | One row per write, inside the write's transaction: `actorType` (USER/TOKEN), `actorLabel`/`actorId`, `action`, `entityType/entityId`, `detail Json` | standalone (never cascaded — outlives deletions) |
| `BackupReport` | `id` cuid | Platform-side backup truth: the manifest each `npm run backup` POSTs to `/api/cron/backup-report`; purged to the last 14 in the same transaction | standalone |
| `Item` | `id` cuid | Core record: `name`, `nameAlt`, `category`, `state`, `fiftyYearsOld`, `provenance`(+`Alt`), `attributes Json`, `slug @unique`, `topRank Int?`, `costBasisIdr Int?`, SKBCB number/scan fields | 1→N Photo, Comparable, Valuation, Listing, SocialPost, LifecycleEvent; 1→1 Sale |
| `Photo` | `id` cuid | One Cloudinary original per row: `publicId`, `format`, `width`, `height`, `position` | N→1 `Item` (cascade) |
| `Comparable` | `id` cuid | Recorded evidence of similar pieces' sold prices: `source`, `url?`, `soldOn`, `price/currency` | N→1 `Item` (cascade) |
| `Valuation` | `id` cuid | Append-only history of the owner-set price range (`minPrice`, `maxPrice`); attribution splits by actor kind: `setById` FK for a human, `setByLabel` for a token (mirrors `AuditEvent`'s split) | N→1 `Item` (cascade), optional N→1 `User` |
| `Listing` | `id` cuid | One offer on one marketplace: `price/currency`, `status` (PLANNED→ACTIVE→ENDED) | N→1 `Item` (cascade), N→1 `Marketplace` |
| `Sale` | `id` cuid | The recorded outcome: `itemId @unique` (an item sells once), `soldOn`, `price/currency` | 1←1 `Item`, N→1 `Marketplace` |
| `Marketplace` | `id` cuid | Sales channel: `name @unique`, `region` (DOMESTIC/INTERNATIONAL — which side of the export gate), editable `feePercent` | 1→N Listing, Sale |
| `ForwarderRate` | `id` cuid | Owner-editable rates: `@@unique([forwarder, zone])`, `basis` (PER_KG / PER_CUBIC_METER), `rateIdr`, `maxKgPerPiece?`, `volumetricDivisor?`, insurance percent + minimum | standalone (seeded) |
| `SocialPost` | `id` cuid | Posting log: free-text `platform`, `postedOn`, `url?` | N→1 `Item` (cascade) |
| `SocialPlatform` | `id` cuid | Settings-managed picker list (`name @unique`); the log stays free-text | standalone |
| `LifecycleEvent` | `id` cuid | Immutable history: `state` + timestamp, written by the transition actions | N→1 `Item` (cascade) |
| `PricingSetting` | `id` = `"main"` | Singleton: `marginPercent`, single FX rate (`fxMarketplaceCurrency`, `fxIdrPerUnit`) | standalone |
| `ShowcaseSetting` | `id` = `"main"` | Singleton: `collectionName`(+`Alt`), `tagline`(+`Alt`), `whatsappNumber?`, hero image publicId/format | standalone |

Enums: `ItemCategory` (12 values — FURNITURE, SEATING, TABLES, CABINETS_STORAGE, DECOR, CERAMICS_PORCELAIN, ART_PAINTINGS, BOOKS, WATCH, PEN, FASHION, OTHER), `ItemState` (DRAFT → CATALOGED → LISTED → RESERVED → SOLD → SHIPPED), `RateBasis`, `MarketplaceRegion`, `ListingStatus`, `AuditActorType` (USER/TOKEN).

Design conventions: sold Items are never deleted (the catalog compounds the family's own sold prices); all `Item` satellites cascade; singletons use a fixed `"main"` id; nulls mean "not yet" (SKBCB pair, `topRank`, `slug`, WhatsApp number) and degrade gracefully; audit rows and backup reports outlive what they describe.

### ER diagram

```mermaid
erDiagram
    USER ||--o{ SESSION : "signs in"
    USER ||--o{ API_TOKEN : "mints"
    USER ||--o{ VALUATION : "set by"
    ITEM ||--o{ PHOTO : "has"
    ITEM ||--o{ COMPARABLE : "priced by evidence"
    ITEM ||--o{ VALUATION : "valued in history"
    ITEM ||--o{ LISTING : "offered as"
    ITEM ||--|| SALE : "sold once"
    ITEM ||--o{ SOCIAL_POST : "promoted by"
    ITEM ||--o{ LIFECYCLE_EVENT : "entered state"
    MARKETPLACE ||--o{ LISTING : "hosts"
    MARKETPLACE ||--o{ SALE : "recorded on"

    USER {
        string id PK
        string email UK
        string name
        string passwordHash
    }
    SESSION {
        string id PK "SHA-256 of cookie token"
        string userId FK
        datetime expiresAt
    }
    ITEM {
        string id PK
        string name
        string nameAlt "optional English name"
        enum category
        enum state "DRAFT..SHIPPED"
        boolean fiftyYearsOld
        string provenance
        string provenanceAlt
        string slug UK "piece page address"
        int topRank "Top-5 strip, null = no"
        int costBasisIdr "family finance"
        string skbcbCertificateNumber "export gate"
        string skbcbScanPublicId
        json attributes "per-category template"
    }
    PHOTO {
        string id PK
        string itemId FK
        string publicId "Cloudinary original"
        string format
        int position
    }
    COMPARABLE {
        string id PK
        string itemId FK
        string source
        decimal price
        string currency
        datetime soldOn
    }
    VALUATION {
        string id PK
        string itemId FK
        decimal minPrice
        decimal maxPrice
        string setById FK
    }
    LISTING {
        string id PK
        string itemId FK
        string marketplaceId FK
        decimal price
        string currency
        enum status "PLANNED|ACTIVE|ENDED"
    }
    SALE {
        string id PK
        string itemId FK "unique - 1:1"
        string marketplaceId FK
        decimal price
        datetime soldOn
    }
    MARKETPLACE {
        string id PK
        string name UK
        enum region "DOMESTIC|INTERNATIONAL"
        decimal feePercent
    }
    SOCIAL_POST {
        string id PK
        string itemId FK
        string platform "free text"
        string url
    }
    LIFECYCLE_EVENT {
        string id PK
        string itemId FK
        enum state
        datetime createdAt
    }
    FORWARDER_RATE {
        string id PK
        string forwarder
        string zone "unique with forwarder"
        enum basis "PER_KG|PER_CUBIC_METER"
        int rateIdr
        int volumetricDivisor
        decimal insurancePercent
    }
    API_TOKEN {
        string id PK
        string name
        string tokenHash "SHA-256; plaintext shown once"
        string prefix "display"
        string scopes "String[]"
        datetime lastUsedAt
        datetime revokedAt
    }
    API_IDEMPOTENCY_KEY {
        string id PK
        string tokenHash "unique with key"
        string key
        string requestHash
        int responseStatus
        datetime expiresAt
    }
    AUDIT_EVENT {
        string id PK
        enum actorType "USER|TOKEN"
        string actorLabel
        string action
        string entityType
        string entityId
    }
    BACKUP_REPORT {
        string id PK
        datetime takenAt
        json manifest
    }
    PRICING_SETTING {
        string id PK "main"
        decimal marginPercent
        string fxMarketplaceCurrency
        decimal fxIdrPerUnit
    }
    SHOWCASE_SETTING {
        string id PK "main"
        string collectionName
        string tagline
        string whatsappNumber
        string heroImagePublicId
    }
```

(`ForwarderRate`, `SocialPlatform`, `PricingSetting`, `ShowcaseSetting`, `AuditEvent`, `BackupReport` are standalone tables — no FK relationships; `ApiIdempotencyKey` binds to its token logically via `tokenHash`.)

## 3. Data Flow & Request Lifecycle

### 3.1 Cockpit mutation (e.g. create or edit an Item)

```
Browser (client form, src/app/family/items/item-form.tsx)
  │  useActionState → POST Server Action
  ▼
Server Action  src/lib/catalog/actions.ts  ("use server")
  │  1. requireUser()  — src/lib/auth/session.ts
  │     cookie token → SHA-256 → Session row → User  (expiry checked; stale row deleted)
  │  2. validateItemForm()  — validation against CATEGORY_TEMPLATES
  │     (Drafts accept gaps; Cataloged completeness gate: missingForCataloged)
  │  3. Prisma writes  — src/lib/db.ts singleton (PrismaPg adapter → PostgreSQL)
  │     + slug derivation (slugifyName/firstFreeSlug) on first Cataloged step
  │  4. revalidateItemPages(itemId)  — src/lib/revalidate.ts
  │     revalidateTag("showcase","max") + revalidatePath(item page, /family, /family/clearance)
  ▼
Return ItemFormState { error, fieldErrors } → form renders; fresh data on next render
```

Every cockpit action follows this shape; only steps 2–3 vary by domain module.

### 3.2 Public Showcase read (cached)

```
Visitor GET /  or  GET /piece/<slug>
  ▼
Server component (src/app/(showcase)/**)
  │  await connection()  — declares the dynamic boundary under cacheComponents
  ▼
listShowcaseItems() / listTopShowcaseItems()  — src/lib/showcase/public-items.ts
  │  "use cache" + cacheTag("showcase") + cacheLife({stale:5, revalidate:60, expire:300})
  │  CACHE HIT  → served from the edge cache; no DB, no Prisma
  │  CACHE MISS → prisma.item.findMany with the public `select` projection
  │               (only CATALOGED / LISTED / RESERVED states; sensitive fields
  │                are never fetched) → mapped to ShowcaseItem with derived
  │                Cloudinary variant URLs (600px small / large view)
  ▼
Rendered HTML; revalidation window keeps edits honest within seconds because
every cockpit mutation busted the "showcase" tag.
```

The projection in `public-items.ts` is deliberate defense in depth: the Showcase cannot leak cost, SKBCB, valuation, listing, sale or lifecycle data because those columns are never in the query.

### 3.3 Authentication

- **Sign-in** (`signIn` action): email lookup → `verifyPassword` against the stored hash, or against a dummy hash when the email is unknown (equalizes timing) → `createSession` mints a 32-byte random token; only its SHA-256 lands in `Session.id` → `httpOnly` cookie (30 days) → redirect to `/family`. Five consecutive failures lock the account for 15 minutes (`User.failedSignIns` / `lockedUntil` — auto-expiring, never extended; success resets); a locked sign-in skips the hash burn entirely.
- **Password formats** (`src/lib/auth/password.ts`): `scrypt2$<salt>$<hash>` with OWASP-aligned params (N=2^16, r=8, p=1, maxmem 96 MiB); legacy `scrypt$` hashes (implicit Node defaults) verify under their own params and **upgrade transparently to `scrypt2` at the next successful sign-in** (try/catch — a failed upgrade never fails the sign-in). Malformed stored strings fail closed.
- **Edge gate** (`src/proxy.ts`, matcher `/family/:path*`): cookie *presence* only — redirects signed-out visitors to `/family/login`. It performs **no validation**; the real session check always happens server-side in `getSessionUser()` / `requireUser()`. The same edge pass mints/propagates the request ID (`x-vercel-id` else UUID) echoed as `X-Request-Id`.
- **Invitations** (`inviteFamilyMember`): an Owner sets email + name + starting password for a new account — which is also an Owner (ADR-0003; no role choice, no email sending).
- **API tokens** (Settings → API access): mint-once plaintext `antq_v1_<32hex>` (shown once, stored only as SHA-256 + display prefix), scoped (`catalog:read/write`, `finance:read`, `settings:write`, `export:run`, …), revocable instantly; every request resolves through `requireApiPrincipal` (`src/lib/api/guard.ts` + `auth/api-auth.ts`) which checks hash → revocation/expiry → scope.

### 3.4 Photo upload

```
Browser: resize-photos.ts downscales originals (harder for bigger batches)
  → addPhotos action  (serverActions.bodySizeLimit = 12mb in next.config.ts)
  → Cloudinary signed direct upload  (SHA-1 param signature, folder per use)
  → Photo row stores publicId/format/width/height/position   (≤ 10 per item)
  → every later use is a derived URL transformation, never a new upload:
      thumbnail 400 · display 1200 · eBay 1600 · Etsy 2000
```

No binaries in Postgres; the database stores only the Cloudinary reference. `isPhotoStorageConfigured()` lets everything-but-photos work without credentials.

### 3.5 Binary downloads (the cockpit ZIP Route Handlers)

`GET /family/items/[id]/listing-kit` (one listing → ZIP: `listing.txt` + marketplace-sized photo files), `GET /family/export/download` (category × marketplace batch → one folder per item + manifest of inclusions/skips), and `GET /family/items/[id]/photos-zip` (data-out ticket 01: `<piece>.zip` carrying every stored original of one piece in position order, named after the piece — `<piece>-1.jpg`, `<piece>-2.jpg`, …; hidden for Drafts at render, refused at the route). All three run `requireUser()`, assemble in memory with JSZip, fetch bytes from Cloudinary, and stream the buffer back.

### 3.6 The backup command (local tooling, not deployed)

`npm run backup` (`scripts/backup.ts`) runs **on the family's PC**, never on Vercel — a real-sized archive (database + all originals) would fight serverless time/size limits. Shape: a **pure plan builder** (`src/lib/backup/plan.ts` — rows in, file plan out: dated folder name, per-piece photo paths, each piece's text-record contents, index lines) plus a thin I/O shell that executes it: the database dumps to standard SQL via a **dockerized `postgres:18-alpine` pg_dump** (production Neon runs Postgres 18; pg_dump must be ≥ the server version; local-database URLs are rewritten to `host.docker.internal` because container-localhost is not the host), photos are pulled from their Cloudinary **original** URLs (`originalUrl` — no transformation), and `backups/<yyyy-mm-dd>-NN/` is written (git-ignored; the shell counts existing folders so same-day runs number themselves `-01`, `-02`, …). Failed photo downloads become `index.txt` notes, never a broken backup. The Neon URL is environment-only, never stored or printed.

### 3.7 A REST API request (the scripted path)

```
Family script  →  /api/v1/**
  │  Bearer antq_v1_… (minted in Settings → API access)
  ▼
guard.requireApiPrincipal  — hash lookup → revoked/expiry gates → scope check
  │                                    (401/403 problem+json, X-Request-Id echoed)
  ▼
rate-limit.checkRateLimit  — fixed windows per kind (reads 120/min, writes 30/min)
  │                                    (429 + RateLimit-*/Retry-After headers)
  ▼
idempotency.claim (unsafe POSTs with Idempotency-Key)
  │        same key+body → replay stored response; same key+different body → 409
  ▼
body.parseStrictJson — unknown/invalid fields named in a 422; oversize → 413
  ▼
write-service use-case  — THE SAME code the cockpit form path calls
  │        (validation, gates, If-Match/ETag → 412, unique-constraint → 409)
  │        Prisma writes + AuditEvent(actor=TOKEN) + revalidate — one transaction
  ▼
problemResponse / success  — RFC 9457 problem+json with requestId, or the
                             contract's status + ETag/Location; the claim resolves
```

The wire refuses what the forms refuse — the SKBCB export gate answers 409
`GATE_EXPORT_BLOCKED` with the family's own message; a stale `If-Match`
answers 412; nothing write-shaped bypasses `write-service.ts`.

### 3.8 Cron, health and observability

- `/api/cron/maintenance` (Vercel cron, 03:00 daily, `CRON_SECRET`-gated): purges expired idempotency claims and stale sessions, runs the backup-staleness watch.
- `/api/cron/backup-report`: each `npm run backup` run POSTs its manifest here (secret-gated); the newest report is what `/api/health` and the staleness watch read as `lastBackupAt` — platform-side truth, independent of the family's PC.
- **Request IDs**: minted at the edge (`src/proxy.ts`), propagated through the request, echoed as `X-Request-Id` and embedded in every problem+json body and log line.
- **Logging**: `src/lib/logger.ts` — single-line structured JSON with a redaction denylist (passwords/tokens/hashes/secrets + Postgres URLs); wired into sign-in (including lockout and hash upgrades) and the write seams.
- **Sentry** (`instrumentation.ts`): errors only, env-gated — inert until `SENTRY_DSN` exists; browser errors via `instrumentation-client.ts`.

## 4. Key Modules & API Boundaries

`src/lib/` is organized as one module per domain concern. Since ADR-0005 the shape is: **`write-service.ts` holds the use-cases once** per write domain; `actions.ts` (the `"use server"` cockpit seam) and the `/api/v1` route handlers are thin adapters over it. Each `actions.ts` remains the module's only exported seam for UI callers (pages, other actions and tests go through it; nothing reaches into a sibling's internals).

| Module | Boundary (exported seam) | Notes |
| --- | --- | --- |
| `auth/` | `signIn`, `signOut`, `inviteFamilyMember` · guards `requireUser` / `requireOwner` · token lifecycle (`api-tokens.ts`) · `api-auth.ts` (token principal) · `api-scopes.ts` (dependency-free, safe for the client form) | `scrypt2` password format + transparent legacy upgrade, sign-in lockout (5 → 15 min), SHA-256 session + token hashes, 30-day expiry |
| `api/` | `guard.ts` (`requireApiPrincipal`), `problem.ts` (RFC 9457 problem+json + requestId), `body.ts` (strict JSON → 422), `idempotency.ts` (claim/replay/resolve), `rate-limit.ts` (per-kind windows), `audit.ts` (TOKEN-actor rows inside the write tx), `error-mapping.ts` (typed errors → problem responses), `etag.ts`, `wire.ts` | the API's machinery; no domain rules live here — those stay in the write-services |
| `catalog/` | actions: `createItem`, `updateItem`, `getItem`, `listItems`, `setCostBasis`, `catalogItem`, `addPhotos`, `removePhoto` · `write-service.ts` (createItemDraft/updateItemRecord/deleteItemDraft/addItemPhotos/removeItemPhoto/reorderItemPhotos) · `service.ts` (API read projections, finance stripped) | Drafts always save; completeness gate for Cataloged (a non-DRAFT piece refuses edits that leave it incomplete); `categories.ts` single source; `slug.ts` stable `/piece/<slug>` addresses with id→slug redirect |
| `lifecycle/` | `canTransition`, `INVENTORY_EXCLUDED_STATES`, transition actions · `write-service.ts` (`transitionItemState` — the one-successor machine + LISTED-requires-ACTIVE-listing + the SKBCB gate as `GateExportBlockedError` → 409 `GATE_EXPORT_BLOCKED`) | one successor per state; writes `LifecycleEvent`; export gate binds international moves at every seam |
| `valuation/` | comparables CRUD, valuation (history-preserving), `search-links.ts` · `write-service.ts` (token-attributed ranges: `setById` human / `setByLabel` token) | deterministic eBay/Etsy sold-search URLs from identifying attributes |
| `listings/` | listing CRUD + status moves, `drafts.ts`, `floors.ts` · `write-service.ts` (offer record/update with activation gates) | floor = cost + margin + fee (+ cheapest eligible forwarder shipping/insurance when a zone is chosen); shows "excluding shipping" rather than vanishing |
| `sales/` | record the Sale · `write-service.ts` (`recordItemSale` in one transaction; the second PUT 409s via `itemId @unique`) | marks the Item Sold; archive-mending path for pre-existing sold pieces |
| `shipping/` | `ForwarderRate` CRUD, `estimates.ts` (pure), `seed.ts`, `parse.ts` (IDR/percent/note/channel parsers shared by both adapters) · `write-service.ts` (marketplace create/edit — region immutable; forwarder-rates upsert by the `{forwarder, zone}` natural key; pricing profile) | per-kg express with volumetric divisors, per-m³ sea, insurance percent + minimum |
| `export/` | `kit.ts` → ZIP bytes; `slug.ts` (shared readable-name rule) · `api-export.ts` (photos ZIPs in the backup naming + listing kits over the API, ≤25 pieces, 50 s soft deadline) · `flat.ts` (pure flat-export builder behind `scripts/export-flat.ts`) | listing kits, batch bundles with manifests, per-item photos ZIP (`buildItemPhotosZip`), the API's real-ZIP export, and the flat share folder |
| `backup/` | `plan.ts` (pure): `buildBackupPlan(items, hero, now)` → `{ dateFolder, entries, textFiles, indexLines }` | the backup's naming and mapping rules; the command shell executing it lives in `scripts/backup.ts` (I/O only, untested by design) |
| `health/` | `service.ts` — `/api/health` readiness + the backup-staleness watch over `BackupReport` rows | platform-side truth, independent of the family's PC |
| `research/` | typed sales-research dataset (`sales-data.ts`): 40 pieces × both age scenarios × both markets, `shipWorthy()`, places/channels/destinations/adjuster | data-only module behind the login-gated `/family/research` page — the page renders it verbatim, no Prisma; family-private (never public) |
| `social/` | posting-log CRUD, `drafts.ts`, platforms list · `write-service.ts` (`recordPostingLog` with platform/notes caps) | platform picker from Settings; log keeps free text |
| `showcase/` | `public-items.ts` (the wall), `settings.ts`, `i18n.ts`, `language.ts`, `links.ts` (absolute piece URLs from request headers), Settings actions · `write-service.ts` (`updateShowcaseProfile` — the hero stays a cockpit upload) · `service.ts` (API read projections) | only path from public pages to Items; EN/ID with mirrored orientation (main fields = Indonesian, `Alt` = English) |
| `photos/` | `cloudinary.ts`: signed upload, variant URLs, `originalUrl`, guards | `PHOTO_VARIANTS` 400/1200/1600/2000 plus the untransformed original (backup + photos ZIP); ≤ 10 photos per item; ≤ 10 per upload |
| cross-cutting | `db.ts` (client singleton), `revalidate.ts` (invalidation), `attention.ts` (Ledger home derived counts), `logger.ts` (structured JSON logs + redaction), `request-id.ts` (X-Request-Id), `instrumentation.ts` (Sentry errors-only, env-gated) | |

## 5. Testing Architecture

The Server Actions layer is the public interface, so tests drive it directly (`vitest`, node environment) against a **real** PostgreSQL test database:

- `vitest.global-setup.ts` applies migrations to `antiques_test` (from `vitest.shared.ts`, overridable via `TEST_DATABASE_URL`); suites truncate between tests.
- `fileParallelism: false` — one shared database means files must run sequentially.
- The only mocks are Next.js runtime transport (cookie jar, redirects, cache invalidation — shared via `src/test/browser-transport.ts`) and, in API route + photo tests, the Cloudinary HTTP endpoint via stubbed `fetch` (a route suite that forgot the stub once fired a real call with the fake test key — refused, no leak; the stub is mandatory in `beforeEach`).
- 62 suites / 506 tests: colocated suites (`src/lib/**/*.test.ts` + the two source-level guards in `src/app/`), plus `tests/api/**` — the contract suite pinning the OpenAPI shapes, the error-shape suite (every 401/403/404/422 carries type/title/status/code/requestId), the authz sweep (every `/api/v1` route walked anonymous/scoped/revoked), and the write-surface route suites (catalog, money, settings, exports — the dealer-trip flow end-to-end).

## 6. Deployment Topology

```
GitHub Actions (verify.yml: typecheck·lint·tests·migration diff;      Neon PostgreSQL (pooled conn string)
  security.yml: gitleaks + dependency audit, scheduled)                     ▲
          │ push                                      DATABASE_URL (PrismaPg adapter)
          ▼                                                │
Vercel (region sin1 — vercel.json)                         │
├─ Next.js app (build: next build,                         │
│   postinstall: prisma generate)                          │
├─ proxy.ts edge gate for /family/* + request IDs          │
├─ /api/v1 REST surface (bearer tokens, problem+json)      │
├─ cron: /api/cron/maintenance (03:00 daily)               │
└─ Edge cache: "showcase" tag        Sentry (errors-only,  │
   busted by cockpit + API mutations   env-gated)          │
                                     Cloudinary (photo + certificate originals,
                                      derived variant URLs, signed uploads)
```

- `cacheComponents: true` — the cockpit declares `connection()` everywhere (never cached); the Showcase caches under the `showcase` tag with a 60 s revalidate / 300 s expire window. `export const runtime` is banned under `cacheComponents` — the local `next build` in the pre-deploy ritual catches what tsc/eslint cannot.
- Schema changes: `prisma migrate dev` locally → committed migrations → `prisma migrate deploy` against Neon from a developer machine; the CI migration-diff gate fails the build when migrations and `schema.prisma` drift. The first Owner is created once by `npm run db:seed` (idempotent upsert).
- `experimental.serverActions.bodySizeLimit = 12mb` in `next.config.ts` exists because phone photos arrive through Server Actions; the browser pre-resizes to keep submits inside it. `next.config.ts` also sets the security response headers (X-Frame-Options DENY, nosniff, referrer policy, HSTS 2y, Permissions-Policy).
- **The backup is local tooling, deliberately outside this topology**: `npm run backup` runs on a family PC against Neon + Cloudinary and writes to disk (§3.6) — the deployed app only receives its manifest via the backup-report channel (§3.8).
