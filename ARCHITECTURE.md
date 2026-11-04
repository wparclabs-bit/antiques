# Architecture — Antiques

Blueprint for senior engineers. Everything here is derived from the code in this repository (`prisma/schema.prisma`, `src/lib/**`, `src/app/**`, `next.config.ts`, `vitest.config.ts`, `docs/adr/`).

## 1. System Overview

**Pattern: modular monolith, server-centric, deployed as a single Next.js application on Vercel.** There is no separate API server, no client state manager, no queue. The entire domain lives in `src/lib/**` as plain TypeScript modules behind `"use server"` Server Actions; React client components exist only for form interactivity and small toggles.

Two sharply separated surfaces in one deployment:

| Surface | Routes | Access | Caching |
| --- | --- | --- | --- |
| **Public Showcase** | `src/app/(showcase)/` — `/` and `/piece/<slug>` | none | edge-cached under the `showcase` tag (`"use cache"`, 60 s revalidate / 5 min expire); busted by cockpit mutations |
| **Owner Cockpit** | `src/app/family/**` | session cookie | never cached; every page/action opens `connection()` (dynamic) and reads per request |

Governing decisions (from `docs/adr/`):

- **ADR-0001** — a seller's cockpit, not a marketplace platform; buyers transact off-app (eBay, Etsy, Tokopedia) and the app records everything around that.
- **ADR-0002** — export-compliance gate: a 50+ year Item cannot be offered internationally until the SKBCB certificate number and scan are both recorded (the pair is treated as one gate).
- **ADR-0003** — one role only. Every account is an **Owner** with full rights; authentication alone gates the app. The former Cataloger role was removed.
- **ADR-0004** — the public Showcase is a separate landing surface reading Items only through the privacy wall (`src/lib/showcase/public-items.ts`).

**Key architectural rules enforced in code**

1. **The Server Actions layer is the app's entire interface.** Pages never call Prisma for writes; tests call the actions directly. There are exactly three Route Handlers, all ZIP downloads (`/family/items/[id]/listing-kit/route.ts`, `/family/export/download/route.ts`, `/family/items/[id]/photos-zip/route.ts`).
2. **The public wall.** Everything outside `/family` reads Items *only* through `public-items.ts`. Its `select` projection *is* the privacy guarantee: cost basis, SKBCB data, valuations, comparables, listings, sales and lifecycle history are never fetched, not merely hidden.
3. **Category templates are a single source** (`src/lib/catalog/categories.ts`): the same `CATEGORY_TEMPLATES` drive the entry form, server-side validation, and detail rendering, so the three cannot drift.
4. **The lifecycle is a state machine** (`src/lib/lifecycle/lifecycle.ts`): each state has exactly one successor; `canTransition` gates every move; the *same actions* that move an Item write its `LifecycleEvent` history, so the log cannot drift from the state it explains.
5. **Pure math beside the seam.** Shipping estimates and the price floor (`src/lib/shipping/estimates.ts`, `src/lib/listings/floors.ts`) do no DB or auth work — the action loads rows and calls them.
6. **Invalidation is spelled once** (`src/lib/revalidate.ts`): every Item-touching mutation calls `revalidateItemPages(itemId)` (item page + `/family` + `/family/clearance` + the `showcase` tag); Showcase Settings actions call `revalidateShowcaseAndSettings()`.

## 2. Database Schema & Data Models

PostgreSQL via Prisma 7 (driver-adapter mode; client generated to `src/generated/prisma`). 15 models, 5 enums. Money is `Decimal(12,2)` in a per-row `currency` for marketplace-facing amounts (marketplaces pay in 2-dp currencies) and whole-IDR `Int` for family finance (cost basis, forwarder rates). `attributes` is schemaless `Json` shaped by the category template.

### Entities

| Model | PK | Purpose / notable columns | Relationships |
| --- | --- | --- | --- |
| `User` | `id` cuid | One role (Owner): `email @unique`, `name`, `passwordHash` (scrypt) | 1→N `Session`, 1→N `Valuation` (as `setBy`) |
| `Session` | `id` = SHA-256 **of** the cookie token | `userId` FK, `expiresAt` (30 days) | N→1 `User` (cascade) |
| `Item` | `id` cuid | Core record: `name`, `nameAlt`, `category`, `state`, `fiftyYearsOld`, `provenance`(+`Alt`), `attributes Json`, `slug @unique`, `topRank Int?`, `costBasisIdr Int?`, SKBCB number/scan fields | 1→N Photo, Comparable, Valuation, Listing, SocialPost, LifecycleEvent; 1→1 Sale |
| `Photo` | `id` cuid | One Cloudinary original per row: `publicId`, `format`, `width`, `height`, `position` | N→1 `Item` (cascade) |
| `Comparable` | `id` cuid | Recorded evidence of similar pieces' sold prices: `source`, `url?`, `soldOn`, `price/currency` | N→1 `Item` (cascade) |
| `Valuation` | `id` cuid | Append-only history of the owner-set price range (`minPrice`, `maxPrice`), `setById` FK | N→1 `Item` (cascade), N→1 `User` |
| `Listing` | `id` cuid | One offer on one marketplace: `price/currency`, `status` (PLANNED→ACTIVE→ENDED) | N→1 `Item` (cascade), N→1 `Marketplace` |
| `Sale` | `id` cuid | The recorded outcome: `itemId @unique` (an item sells once), `soldOn`, `price/currency` | 1←1 `Item`, N→1 `Marketplace` |
| `Marketplace` | `id` cuid | Sales channel: `name @unique`, `region` (DOMESTIC/INTERNATIONAL — which side of the export gate), editable `feePercent` | 1→N Listing, Sale |
| `ForwarderRate` | `id` cuid | Owner-editable rates: `@@unique([forwarder, zone])`, `basis` (PER_KG / PER_CUBIC_METER), `rateIdr`, `maxKgPerPiece?`, `volumetricDivisor?`, insurance percent + minimum | standalone (seeded) |
| `SocialPost` | `id` cuid | Posting log: free-text `platform`, `postedOn`, `url?` | N→1 `Item` (cascade) |
| `SocialPlatform` | `id` cuid | Settings-managed picker list (`name @unique`); the log stays free-text | standalone |
| `LifecycleEvent` | `id` cuid | Immutable history: `state` + timestamp, written by the transition actions | N→1 `Item` (cascade) |
| `PricingSetting` | `id` = `"main"` | Singleton: `marginPercent`, single FX rate (`fxMarketplaceCurrency`, `fxIdrPerUnit`) | standalone |
| `ShowcaseSetting` | `id` = `"main"` | Singleton: `collectionName`(+`Alt`), `tagline`(+`Alt`), `whatsappNumber?`, hero image publicId/format | standalone |

Enums: `ItemCategory` (12 values — FURNITURE, SEATING, TABLES, CABINETS_STORAGE, DECOR, CERAMICS_PORCELAIN, ART_PAINTINGS, BOOKS, WATCH, PEN, FASHION, OTHER), `ItemState` (DRAFT → CATALOGED → LISTED → RESERVED → SOLD → SHIPPED), `RateBasis`, `MarketplaceRegion`, `ListingStatus`.

Design conventions: sold Items are never deleted (the catalog compounds the family's own sold prices); all `Item` satellites cascade; singletons use a fixed `"main"` id; nulls mean "not yet" (SKBCB pair, `topRank`, `slug`, WhatsApp number) and degrade gracefully.

### ER diagram

```mermaid
erDiagram
    USER ||--o{ SESSION : "signs in"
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

(`ForwarderRate`, `SocialPlatform`, `PricingSetting`, `ShowcaseSetting` are standalone tables — no FK relationships.)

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

- **Sign-in** (`signIn` action): email lookup → scrypt `verifyPassword` against the stored hash, or against a dummy hash when the email is unknown (equalizes timing) → `createSession` mints a 32-byte random token; only its SHA-256 lands in `Session.id` → `httpOnly` cookie (30 days) → redirect to `/family`.
- **Edge gate** (`src/proxy.ts`, matcher `/family/:path*`): cookie *presence* only — redirects signed-out visitors to `/family/login`. It performs **no validation**; the real session check always happens server-side in `getSessionUser()` / `requireUser()`.
- **Invitations** (`inviteFamilyMember`): an Owner sets email + name + starting password for a new account — which is also an Owner (ADR-0003; no role choice, no email sending).
- Passwords: `scrypt` via `node:crypto` (`src/lib/auth/password.ts`).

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

### 3.5 Binary downloads (the three Route Handlers)

`GET /family/items/[id]/listing-kit` (one listing → ZIP: `listing.txt` + marketplace-sized photo files), `GET /family/export/download` (category × marketplace batch → one folder per item + manifest of inclusions/skips), and `GET /family/items/[id]/photos-zip` (data-out ticket 01: `<piece>.zip` carrying every stored original of one piece in position order, named after the piece — `<piece>-1.jpg`, `<piece>-2.jpg`, …; hidden for Drafts at render, refused at the route). All three run `requireUser()`, assemble in memory with JSZip, fetch bytes from Cloudinary, and stream the buffer back.

### 3.6 The backup command (local tooling, not deployed)

`npm run backup` (`scripts/backup.ts`) runs **on the family's PC**, never on Vercel — a real-sized archive (database + all originals) would fight serverless time/size limits. Shape: a **pure plan builder** (`src/lib/backup/plan.ts` — rows in, file plan out: dated folder name, per-piece photo paths, each piece's text-record contents, index lines) plus a thin I/O shell that executes it: the database dumps to standard SQL via a **dockerized `postgres:18-alpine` pg_dump** (production Neon runs Postgres 18; pg_dump must be ≥ the server version; local-database URLs are rewritten to `host.docker.internal` because container-localhost is not the host), photos are pulled from their Cloudinary **original** URLs (`originalUrl` — no transformation), and `backups/<yyyy-mm-dd>-NN/` is written (git-ignored; the shell counts existing folders so same-day runs number themselves `-01`, `-02`, …). Failed photo downloads become `index.txt` notes, never a broken backup. The Neon URL is environment-only, never stored or printed.

## 4. Key Modules & API Boundaries

`src/lib/` is organized as one module per domain concern. Each `actions.ts` is the module's only exported seam (pages, other actions and tests go through it; nothing reaches into a sibling's internals).

| Module | Boundary (exported seam) | Notes |
| --- | --- | --- |
| `auth/` | `signIn`, `signOut`, `inviteFamilyMember` · guards `requireUser` / `requireOwner` | scrypt, SHA-256 session tokens, 30-day expiry |
| `catalog/` | `createItem`, `updateItem`, `getItem`, `listItems`, `setCostBasis`, `catalogItem`, `addPhotos`, `removePhoto` | Drafts always save; completeness gate for Cataloged; `categories.ts` single source; `slug.ts` stable `/piece/<slug>` addresses with id→slug redirect |
| `lifecycle/` | `canTransition`, `INVENTORY_EXCLUDED_STATES`, transition actions | one successor per state; writes `LifecycleEvent`; export gate binds international moves |
| `valuation/` | comparables CRUD, valuation (history-preserving), `search-links.ts` | deterministic eBay/Etsy sold-search URLs from identifying attributes |
| `listings/` | listing CRUD + status moves, `drafts.ts`, `floors.ts` | floor = cost + margin + fee (+ cheapest eligible forwarder shipping/insurance when a zone is chosen); shows "excluding shipping" rather than vanishing |
| `sales/` | record the Sale | marks the Item Sold; archive-mending path for pre-existing sold pieces (guard in the action, not the schema) |
| `shipping/` | `ForwarderRate` CRUD, `estimates.ts` (pure), `seed.ts` | per-kg express with volumetric divisors, per-m³ sea, insurance percent + minimum |
| `export/` | `kit.ts` → ZIP bytes; `slug.ts` (shared readable-name rule) | listing kits, batch bundles with manifests, and the per-item photos ZIP (`buildItemPhotosZip` — originals in position order, Cataloged onward) |
| `backup/` | `plan.ts` (pure): `buildBackupPlan(items, hero, now)` → `{ dateFolder, entries, textFiles, indexLines }` | the backup's naming and mapping rules; the command shell executing it lives in `scripts/backup.ts` (I/O only, untested by design) |
| `research/` | typed sales-research dataset (`sales-data.ts`): 40 pieces × both age scenarios × both markets, `shipWorthy()`, places/channels/destinations/adjuster | data-only module behind the login-gated `/family/research` page — the page renders it verbatim, no Prisma; family-private (never public) |
| `social/` | posting-log CRUD, `drafts.ts`, platforms list | platform picker from Settings; log keeps free text |
| `showcase/` | `public-items.ts` (the wall), `settings.ts`, `i18n.ts`, `language.ts`, `links.ts` (absolute piece URLs from request headers), Settings actions | only path from public pages to Items; EN/ID with mirrored orientation (main fields = Indonesian, `Alt` = English) |
| `photos/` | `cloudinary.ts`: signed upload, variant URLs, `originalUrl`, guards | `PHOTO_VARIANTS` 400/1200/1600/2000 plus the untransformed original (backup + photos ZIP); ≤ 10 photos per item; ≤ 10 per upload |
| cross-cutting | `db.ts` (client singleton), `revalidate.ts` (invalidation), `attention.ts` (Ledger home derived counts — "nothing here is a task engine") | |

## 5. Testing Architecture

The Server Actions layer is the public interface, so tests drive it directly (`vitest`, node environment) against a **real** PostgreSQL test database:

- `vitest.global-setup.ts` applies migrations to `antiques_test` (from `vitest.shared.ts`, overridable via `TEST_DATABASE_URL`); suites truncate between tests.
- `fileParallelism: false` — one shared database means files must run sequentially.
- The only mocks are Next.js runtime transport (cookie jar, redirects, cache invalidation — shared via `src/test/browser-transport.ts`) and, in photo tests, the Cloudinary HTTP endpoint via stubbed `fetch`.
- 16 colocated suites (`src/lib/**/*.test.ts`), one per domain module plus `slug` and `attention`.

## 6. Deployment Topology

```
Vercel (region sin1 — vercel.json)          Neon PostgreSQL (pooled conn string)
├─ Next.js app (build: next build,          ▲
│   postinstall: prisma generate)            │ DATABASE_URL (PrismaPg adapter)
├─ proxy.ts edge gate for /family/*          │
└─ Edge cache: "showcase" tag               Cloudinary (photo + certificate originals,
   busted by cockpit mutations               derived variant URLs, signed uploads)
```

- `cacheComponents: true` — the cockpit declares `connection()` everywhere (never cached); the Showcase caches under the `showcase` tag with a 60 s revalidate / 300 s expire window.
- Schema changes: `prisma migrate dev` locally → committed migrations → `prisma migrate deploy` against Neon from a developer machine; the first Owner is created once by `npm run db:seed` (idempotent upsert).
- `experimental.serverActions.bodySizeLimit = 12mb` in `next.config.ts` exists because phone photos arrive through Server Actions; the browser pre-resizes to keep submits inside it.
- **The backup is local tooling, deliberately outside this topology**: `npm run backup` runs on a family PC against Neon + Cloudinary and writes to disk (§3.6) — the deployed app never touches it.
