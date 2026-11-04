# System Design — Antiques

Production-grade system design document, derived strictly from the code in this repository. Companion documents: [`ARCHITECTURE.md`](ARCHITECTURE.md) (module boundaries & data model), [`README-REPO.md`](README-REPO.md) (onboarding).

## 1. System Overview & Architectural Style

**Architectural style: Server-centric Modular Monolith, deployed as a single Next.js (App Router) application on Vercel's serverless/edge runtime.** There is no API layer, no microservices, no message queue, no client state manager. The domain is partitioned into thirteen cohesive modules under `src/lib/`, each exposing exactly one seam (`actions.ts` marked `"use server"`); React Server Components render pages and client components exist only for form interactivity and small toggles (23 files marked `"use client"`, all under `src/app/` and `src/components/`). One deliberate exception lives outside the deployment: the **backup command** (`scripts/backup.ts` + the pure `src/lib/backup/plan.ts`) runs on the family's own PC — a real-sized archive would fight serverless time/size limits. One data-only module (`research/`) backs the login-gated sales-research page with typed constants instead of a seam.

Two system boundaries in one deployment, with deliberately opposite caching postures:

| Boundary | Entry points | Trust | Cache posture |
| --- | --- | --- | --- |
| **Public Showcase** | `src/app/(showcase)/page.tsx` (`/`), `src/app/(showcase)/piece/[id]/page.tsx` (`/piece/<slug>`) | anonymous visitors | edge-cached under the `showcase` tag |
| **Owner Cockpit** | `src/app/family/**` (Ledger/Catalog, items, clearance, export, sales, settings, login) | session cookie | never cached; every read is per-request |

Additional entry points:

- **Edge middleware** — `src/proxy.ts`, matcher `/family/:path*`: cookie-*presence* gate only (redirects anonymous visitors to `/family/login`); performs no validation. Real authorization lives server-side in `requireUser()` / `requireOwner()`, which every page and action calls.
- **Route Handlers (the only three)** — `src/app/family/items/[id]/listing-kit/route.ts`, `src/app/family/export/download/route.ts`, and `src/app/family/items/[id]/photos-zip/route.ts`; all return in-memory ZIP binaries.
- **Server Actions** — the application's entire write and read interface. No REST/GraphQL endpoints exist.

**Non-goals fixed by ADRs** (`docs/adr/`): not a marketplace platform (buyers transact on eBay/Etsy/Tokopedia off-app; ADR-0001); one role only — every account is an Owner (ADR-0003); the public Showcase is a separate read surface that never touches private columns (ADR-0004); export compliance (SKBCB) gates international listings in code, not process (ADR-0002).

## 2. High-Level Architecture Diagram

```mermaid
graph TD
    subgraph Clients
        V["Visitor browser<br/>(Showcase, anonymous)"]
        O["Family browser<br/>(Cockpit, session cookie)"]
    end

    subgraph Vercel["Vercel (region sin1, vercel.json)"]
        E["proxy.ts<br/>edge gate — cookie presence only"]
        subgraph RSC["React Server Components (RSC)"]
            S["(showcase) pages<br/>landing + /piece/&lt;slug&gt;"]
            F["family pages<br/>Ledger, item dossier, settings, sales"]
        end
        A["Server Actions — 'use server' seams<br/>auth · catalog · lifecycle · valuation ·<br/>listings · sales · social · shipping ·<br/>showcase · photos"]
        RH["Route Handlers (ZIP)<br/>listing-kit · export/download · photos-zip"]
        CACHE["Next.js cache<br/>'showcase' tag<br/>(stale 5s · revalidate 60s · expire 300s)"]
        INV["revalidate.ts<br/>revalidateTag('showcase','max')<br/>+ revalidatePath(cockpit pages)"]
    end

    subgraph Data
        PG[("Neon PostgreSQL<br/>15 tables via Prisma 7<br/>PrismaPg driver adapter")]
        CDNB["Cloudinary delivery CDN<br/>res.cloudinary.com<br/>derived variant URLs<br/>f_auto,q_auto,c_limit"]
        CDNU["Cloudinary Upload API<br/>api.cloudinary.com<br/>signed SHA-1 POSTs"]
    end

    O -->|"GET /family/*"| E --> F
    V -->|"GET / , /piece/*"| S
    O -->|"form submit (useActionState)"| A
    F -->|"server-side read"| A
    S -->|"read through cache<br/>public-items.ts 'use cache'"| CACHE
    CACHE -->|"cache miss: projected select"| PG
    A -->|"Prisma writes / reads"| PG
    A -->|"revalidate after mutation"| INV
    INV -.->|"busts"| CACHE
    INV -.->|"freshen cockpit pages"| F
    A -->|"signed upload (≤10/item,<br/>browser pre-resized)"| CDNU
    S -->|"&lt;img&gt; derived URLs"| CDNB
    O -->|"&lt;img&gt; + fl_attachment"| CDNB
    RH -->|"JSZip in memory;<br/>fetch variant bytes (best-effort)"| CDNB
    RH -->|"ZIP stream"| O

    V -.->|"wa.me deep link<br/>(only when number set)"| WA["WhatsApp"]
    O -.->|"public search URLs<br/>(human-followed, no API)"| MKT["eBay / Etsy"]
```

Solid arrows carry data through the running system; dashed arrows are URL handoffs the app generates but does not call (no eBay/Etsy/WhatsApp SDKs exist in the code).

## 3. Core Component Breakdown

### 3.1 Domain modules (`src/lib/` — one seam each)

| Module | Responsibility | Key exported behavior |
| --- | --- | --- |
| `auth/` | Accounts and sessions. Single role (Owner, ADR-0003). scrypt password hashing (`node:crypto`); sessions are 32-byte random tokens in an `httpOnly` cookie, database stores only the SHA-256 hash; 30-day expiry with stale-row deletion. Unknown-email sign-ins burn a dummy scrypt comparison to equalize timing. | `signIn`, `signOut`, `inviteFamilyMember`; guards `requireUser`, `requireOwner` |
| `catalog/` | Item CRUD and photos. Drafts always save (lenient); `categories.ts` is the single source of per-category attribute schemas driving form + validation + rendering; Draft→Cataloged completeness gate; slug derivation (`slugifyName`, `firstFreeSlug`) for stable `/piece/<slug>` addresses with id→slug redirect. | `createItem`, `updateItem`, `getItem`, `listItems`, `setCostBasis`, `catalogItem`, `addPhotos`, `removePhoto` |
| `lifecycle/` | The Item state machine: DRAFT → CATALOGED → LISTED → RESERVED → SOLD → SHIPPED, one successor per state, `canTransition` enforced in every action; the same actions append `LifecycleEvent` rows so history cannot drift. | `canTransition`, `INVENTORY_EXCLUDED_STATES`, transition actions |
| `valuation/` | Comparables (recorded sold-price evidence) and append-only Valuation ranges set by a human. `search-links.ts` builds deterministic eBay/Etsy sold-search URLs from identifying template attributes — no AI, no API (Etsy has no sold-only search; documented in code). | comparables/valuation actions, `buildSoldSearchQuery` |
| `listings/` | Marketplace offers (PLANNED → ACTIVE → ENDED, forward-only) + `drafts.ts` copy-ready listing packages + `floors.ts` price-floor math (pure): cost + margin + marketplace fee, plus the cheapest eligible forwarder's shipping/insurance when a destination zone is chosen — flagged "excluding shipping" rather than hidden when it cannot quote. | listing actions, `computePriceFloor` consumers |
| `sales/` | Records the Sale and marks the Item Sold in **one action**. Archive-mending path: items marked Sold before sale-recording existed get their record attached without another state move; a duplicate `Sale` is rejected by action guard (schema has `itemId @unique`). | `recordSale` |
| `shipping/` | Owner-editable forwarder rate table (per-kg express with volumetric divisors, per-m³ sea, insurance percent + minimum, per-piece weight caps); `estimates.ts` is pure math (no DB/auth); `seed.ts` loads researched starting values. | rate CRUD, quote functions |
| `export/` | Listing kits as ZIPs via JSZip: per-listing (`listing.txt` + marketplace-sized photo files), category × marketplace batches (one folder per item + manifest of inclusions/skips), and the per-item photos ZIP (`buildItemPhotosZip` — every stored original in position order in `<piece>.zip`, files named after the piece (`<piece>-1.jpg`, …); Draft/unknown/no-photos ⇒ null → 404; hidden for Drafts at render). `slug.ts` holds the shared readable-name rule. | kit builders returning `{ filename, bytes }` |
| `backup/` | The family-data backup's pure plan: `buildBackupPlan(items, hero, now, sequence)` → `backups/<date>-NN/` folder name (same-day runs number themselves `-01`, `-02`, …), per-piece photo paths (position order), each piece's text record (names, both stories, condition, template details with units), certificate scans, the showcase hero, index lines. **Every file inside a piece's folder is named after the piece** (`<piece>-1.jpg`, `<piece>.txt`, `<piece>-certificate.pdf`) — a file stays identifiable outside its folder. No I/O — the command shell (`scripts/backup.ts`) executes it: dockerized `postgres:18-alpine` pg_dump to standard SQL, Cloudinary original downloads, writes under git-ignored `backups/<date>-NN/`. | `buildBackupPlan` (the command runs locally, never on Vercel) |
| `social/` | Posting-log CRUD (free-text platform so one-offs never need list membership) + drafts for Instagram/Story/Facebook; platform picker fed by the Settings-managed `SocialPlatform` list. | post actions, drafts |
| `showcase/` | The public wall and its settings. `public-items.ts` is the **only** path from public pages to Items — its `select` projection never fetches cost, SKBCB, valuation, listing, sale, or lifecycle columns (privacy by query shape, proven by tests); `settings.ts` (singleton `ShowcaseSetting`, graceful fallbacks); `i18n.ts` (EN/ID dictionary derived types); `language.ts` (cookie). | `listShowcaseItems`, `listTopShowcaseItems`, `nameFor`/`storyFor`, `getShowcaseView`, Settings actions |
| `photos/` | Cloudinary integration: signed direct uploads (SHA-1 param signature) into per-use folders (`antiques/items`, `antiques/showcase`, `antiques/certificates`); every read is a derived URL (`f_auto,q_auto,c_limit,w_,h_`) at 400/1200/1600/2000 px — never a second upload. Server-side re-checks of type/size/count (browser can be bypassed). Limits: ≤10 per item, ≤10 per upload, 10 MB per file. | `uploadItemPhoto`, `uploadShowcaseHero`, `uploadCertificateScan`, `destroyItemPhoto`, `imageUrl`, `photoVariantUrl`, `photoUploadProblem` |

### 3.2 Cross-cutting infrastructure

| Component | Responsibility |
| --- | --- |
| `db.ts` | Prisma client singleton over the `PrismaPg` driver adapter; throws at boot when `DATABASE_URL` is missing; dev hot-reload reuse via `globalThis`. |
| `revalidate.ts` | Single place spelling cache tags and invalidation: `declareShowcaseCache()` (tag + cacheLife) opens every cached read; `revalidateShowcase()` busts the tag (`revalidateTag("showcase","max")`); `revalidateItemPages(itemId)` freshens item page + `/family` + `/family/clearance` + showcase; `revalidateShowcaseAndSettings()` for the settings trio. A new action cannot forget a page. |
| `attention.ts` | Ledger-home derived rows — every "attention" row is a count over existing records with a plain filter link; explicitly not a task engine. |
| `src/proxy.ts` | Edge redirect gate for `/family/*` (presence of the session cookie only). |
| `src/test/browser-transport.ts` | Shared Next.js transport mocks (cookies, redirects, cache invalidation) used by all suites. |

### 3.3 UI component tree (selection)

- **Showcase** (`src/app/(showcase)/`): `site-navbar` (glass, both states), `top-picks-accordion` (hover/one-tap expand panel; capture-phase touch gate), `piece/photos`, `whatsapp-button`, `language-toggle`, `theme-toggle` (localStorage + `<html class="dark">` as truth via `useSyncExternalStore`, pre-paint script in layout), `SideRays` (GSAP hero effect), `AccordionGallery`.
- **Cockpit** (`src/app/family/`): forms split by concern per dossier tab (`item-forms`, `lifecycle-forms`, `listing-forms`, `valuation-forms`, `social-forms`, `settings-forms`, `showcase-forms`), all wired through `useActionState` → Server Actions returning `ActionState`/`ItemFormState` error objects; `items/resize-photos.ts` downscales originals client-side before upload; `form-error`, `photos-input`, `dossier-tabs`.
- **Primitives**: `src/components/ui/*` (shadcn-style, Base UI: button, input, select, card, badge, checkbox, label, textarea).

## 4. Data Flow & Request Lifecycle — Critical Action: Record an Item with Photos

This is the app's load-bearing write path: the family's phone camera produces multi-MB originals, the record must always save (lenient Draft), photos must land on Cloudinary exactly once, and the public Showcase must reflect the piece within seconds once it is Cataloged.

```mermaid
sequenceDiagram
    autonumber
    participant B as Family browser
    participant P as proxy.ts (edge)
    participant RSC as items/new RSC page
    participant SA as catalog actions ("use server")
    participant S as auth/session
    participant V as catalog/validation
    participant C as Cloudinary Upload API
    participant DB as Neon PostgreSQL (Prisma)
    participant N as revalidate.ts

    B->>P: GET /family/items/new
    P->>RSC: cookie present → pass through
    RSC->>S: requireUser()
    S->>DB: Session by SHA-256(token) → User
    DB-->>S: user (or deleted-expired row)
    S-->>RSC: SessionUser
    RSC-->>B: form (fields from CATEGORY_TEMPLATES)

    Note over B: resize-photos.ts downscales<br/>originals (harder for big batches)

    B->>SA: createItem(formData) via useActionState
    SA->>S: requireUser()
    SA->>V: validateItemForm — lenient Draft<br/>(bad data rejected, gaps allowed)
    SA->>DB: INSERT Item (state=DRAFT)
    SA-->>B: ItemFormState { error: null }

    B->>SA: addPhotos(files) — up to 10, ≤10 MB each
    SA->>S: requireUser()
    SA->>V: photoUploadProblem — server re-checks<br/>type/size/count (picker can be bypassed)
    loop each file (≤10)
        SA->>C: POST image/upload, signed (SHA-1),<br/>folder antiques/items
        C-->>SA: public_id, format, width, height
        SA->>DB: INSERT Photo {position}
    end
    SA->>N: revalidateItemPages(itemId)
    N->>N: revalidateTag("showcase","max")
    N->>N: revalidatePath(item, /family, /family/clearance)
    SA-->>B: thumbnails via derived URLs

    Note over B: family completes details, presses<br/>"Mark as Cataloged"

    B->>SA: catalogItem(itemId)
    SA->>S: requireUser()
    SA->>V: missingForCataloged — completeness gate
    SA->>DB: UPDATE state=CATALOGED; slug ← firstFreeSlug(name)
    SA->>DB: INSERT LifecycleEvent(CATALOGED)
    SA->>N: revalidateItemPages(itemId)
    Note over N: showcase tag now stale —<br/>next visitor triggers revalidate (60s window)

    B->>B: Visitor GET / later → cache miss →<br/>public-items.ts projected select renders the piece
```

Failure behavior at each hop: validation returns `fieldErrors` to the form (no crash, nothing saved for rejected data); Cloudinary failures raise `PhotoStorageError`, converted to a form error — the Item row still stands; the DB write and the cache bust are ordered so a mutation never completes without invalidating.

## 5. State Management & Caching Strategy

There is no global client state manager and no server state library. State is distributed across four layers, each owning exactly what belongs to it:

| Layer | Mechanism | Contents |
| --- | --- | --- |
| **Persistent server state** | Neon PostgreSQL via Prisma | All domain truth: Items + satellites, Users/Sessions, singletons (`PricingSetting`, `ShowcaseSetting` id `"main"`), rate tables, logs. Money: `Decimal(12,2)` + `currency` for marketplace amounts, whole-IDR `Int` for family finance. |
| **Identity state** | `httpOnly` session cookie ↔ `Session` row (SHA-256 token hash, 30-day expiry) | Cockpit authentication. Cockpit pages/actions call `requireUser()` per request; each check opens with `await connection()` so the clock is never evaluated during prerender under `cacheComponents`. |
| **Visitor preference state** | Cookie `showcase_lang` (`en` default; server-rendered strings, no locale routing) · localStorage `showcase_theme` (truth = `<html class="dark">`, pre-paint script; cockpit is light-only by construction) | Per-browser only; never sent to the server except the language cookie. |
| **Form/UI state** | `useActionState` + local `useState` in the 23 client components | Errors and pending flags only — the server remains the source of truth; actions return `ActionState`-style objects instead of throwing. |

**Caching strategy (Next.js `cacheComponents` regime):**

1. **Public Showcase — cached at the edge.** Every read in `public-items.ts` and the settings helper opens with `"use cache"` + `cacheTag("showcase")` + `cacheLife({ stale: 5, revalidate: 60, expire: 300 })` (declared once in `declareShowcaseCache()`). Visitors get cache hits; the window keeps design iterations and direct-DB changes visible fast.
2. **Mutations bust by tag.** Any cockpit mutation touching Item-visible data calls `revalidateShowcase()` → `revalidateTag("showcase", "max")` — every cached entry under the tag goes stale immediately, so the window stays honest within seconds.
3. **Cockpit — never cached.** Family pages declare `connection()` (dynamic) and read per request; after mutations, `revalidatePath` freshens the exact pages (`/family/items/[id]`, `/family`, `/family/clearance`, `/family/settings`, `/`). The singletons (`ShowcaseSetting`, `PricingSetting`) are small reads, revalidated with the pages they feed.
4. **Media is never cached in the app.** Photo reads are derived Cloudinary URLs served from their CDN (`f_auto,q_auto,c_limit`); the database stores only `{ publicId, format, width, height, position }`. One original per photo, every size a transformation.
5. **Client-side payload control.** The browser pre-resizes photos (`resize-photos.ts`, harder compression for larger batches) so Server Action submits stay under the 12 MB `bodySizeLimit`; the server re-validates all constraints (`photoUploadProblem`) because the client can be bypassed.

## 6. External Integrations & Failure Modes

The codebase contains exactly **two external HTTP call sites** (`grep fetch( src`): the Cloudinary Upload API and Cloudinary's delivery CDN. eBay, Etsy, Tokopedia and WhatsApp are URL *generators*, never API clients.

| Integration | Where | Call pattern | Failure mode (as coded) |
| --- | --- | --- | --- |
| **Cloudinary Upload API** (`api.cloudinary.com/v1_1/<cloud>/image/upload`, `image/destroy`) | `src/lib/photos/cloudinary.ts` | Direct `fetch` + `FormData`; request signed with SHA-1 of sorted params + API secret; timestamped. Three folders: `antiques/items`, `antiques/showcase`, `antiques/certificates` (compliance evidence isolated from family-photo cleanup). | Non-configured credentials → `PhotoStorageError("Photo storage is not configured yet…")` → surfaced as a form error; recording items still works. Non-OK response → parse the JSON `error.message` for detail, else keep `status <n>` → `PhotoStorageError("Cloudinary refused the request: …")` → form error. Non-JSON body tolerated (status-only detail). |
| **Cloudinary destroy** | `destroyItemPhoto` | Best-effort, wrapped in `try { } catch { }` — **intentionally swallowed**: the DB row is already gone, the orphaned original is cleaned up on Cloudinary's side eventually or via their console; never blocks the user's action. | |
| **Cloudinary delivery CDN** (`res.cloudinary.com/.../image/upload/f_auto,q_auto,c_limit,…`) | `imageUrl` (URL builder) · `src/lib/export/kit.ts` (`fetchPhoto`) | Reads are URL transformations — zero API calls, CDN-served. `attachmentUrl` swaps in `fl_attachment` for per-photo downloads. | `imageUrl` returns `null` when storage is unconfigured → UI renders without thumbnails/hero (graceful degrade). Kit builder: failed photo fetch → `null` → the manifest records the skip; the ZIP still ships. |
| **WhatsApp** | `wa.me` deep links (`whatsappEnquireUrl`, `whatsapp-button.tsx`) | URL handoff only. | Number unset in `ShowcaseSetting` → buttons are not rendered anywhere on public pages (schema-documented degrade). |
| **eBay / Etsy (sold-search links)** | `src/lib/valuation/search-links.ts` | Deterministic public search URLs built from name + `identifying` template attributes (query capped at 80 chars, trimmed back to the last whole term). No API, no key. | Etsy has no sold-only search — code documents the limitation: plain search, the Owner eyeballs sold badges. Tokopedia is domestic-only via `Marketplace.region`. |
| **Neon PostgreSQL** | `src/lib/db.ts` (driver-adapter `PrismaPg`) · `scripts/backup.ts` (dockerized pg_dump, local runs only) | Single pooled connection string from `DATABASE_URL`. The backup dumps via a `postgres:18-alpine` container (server-version rule: pg_dump ≥ server; production Neon runs Postgres 18) with `localhost` rewritten to `host.docker.internal` for local targets. | Missing `DATABASE_URL` → immediate boot error with a pointed message. Migration drift handled by committed migrations (`db:migrate` / `db:deploy`); `docker/initdb` creates the separate test database locally. Backup: no URL or Docker down → clear error before any work; dump failure → single clear message with the first non-empty detail line. |
| **Backup photo pulls (CDN originals, local tooling)** | `scripts/backup.ts` | `fetch` of each `originalUrl` (the untransformed stored file) to `backups/<date>-NN/photos/<slug>/<slug>-N.<ext>`; failed downloads become `index.txt` notes — never a broken backup. | |

**Cross-cutting failure philosophy, as enforced in code:**

1. **Errors are values at the seam.** Server Actions return `{ error, fieldErrors }` objects instead of throwing; only auth failures redirect and only transport-level concerns (`PhotoStorageError`) cross as exceptions before being converted.
2. **Degrade, don't disable.** Optional integrations (Cloudinary, WhatsApp number, tagline, alt-language fields, Top-5) are nullable by design; each unset value removes exactly one feature and nothing else.
3. **Write-then-invalidate ordering.** Cache busts happen inside the same action, after the DB write succeeds — a mutation can never complete while leaving the Showcase stale.
4. **Privacy is not a failure mode.** The public wall's projected `select` means a query bug elsewhere cannot leak cost, SKBCB, valuation, listing, or sale data to the public pages — those columns are never fetched there.
