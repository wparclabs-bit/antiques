# Antiques — Seller's Cockpit & Public Showcase

A private web application for an Indonesian family selling inherited antiques abroad, with a public-facing storefront. The family catalogs every Item, prices it with recorded evidence (comparables → valuation history), respects Indonesia's export law (SKBCB certificate gate), produces ready-to-paste marketplace listings (eBay / Etsy / Tokopedia), records sales, and ships via forwarder rate tables. Visitors see a bilingual (English / Indonesian) public Showcase — hero landing, "Collection" ledger cards linking `/category/<slug>` pages, per-piece pages, Top-5 picks — and request pieces over WhatsApp. Buyers never transact in this app. **v1.0.0 released 2026-11-05; the REST API (`/api/v1`, ADR-0005) followed — Owner-accepted 2026-11-17.**

**Core capabilities**

- **Catalog** — 12 categories driven by per-category attribute templates; drafts always save; a completeness gate controls Draft → Cataloged; up to 10 photos per item stored once on Cloudinary with derived size variants.
- **Valuation** — recorded comparables (sold prices for similar pieces), human-set valuation ranges kept as history, deterministic eBay/Etsy sold-search links.
- **Listings & price floor** — one item on many marketplaces; PLANNED → ACTIVE → ENDED statuses; a computed price floor (cost + margin + fee + cheapest eligible forwarder shipping/insurance).
- **Export compliance (SKBCB)** — 50+ year items cannot be listed internationally until both certificate number and certificate scan are recorded.
- **Sales & lifecycle** — recording a Sale marks the item Sold; every state entry is logged in an immutable LifecycleEvent history; sold pieces stay in the catalog forever.
- **Shipping** — owner-editable forwarder rate table (per-kg express / per-m³ sea), volumetric rules, insurance quoting.
- **Listing kits** — one ZIP per listing (copy-ready `listing.txt` + marketplace-sized photos), or category × marketplace batches with a manifest.
- **Social posting log** — drafts for Instagram/Story/Facebook plus a free-text log of where the family actually posted.
- **Public Showcase** — edge-cached, bilingual landing (hero, Top-5 picks accordion, "Collection" ledger cards) + `/category/<slug>` pages and `/piece/<slug>` pages, WhatsApp request buttons, language and theme toggles.
- **Owner cockpit** — Ledger home with attention rows, searchable catalog, inventory views, clearance checklist, sales list, settings (pricing, showcase identity, social platforms, Top-5, **API access**).
- **REST API** — `/api/v1` (ADR-0005): 14 read + 21 write endpoints riding the same use-case layer as the cockpit forms — bearer tokens with scopes, strict bodies, Idempotency-Key replay, per-kind rate limits, If-Match stale checks, audit rows naming the actor, RFC 9457 problem+json errors. Contract: [`docs/architecture/04_OPENAPI.yaml`](docs/architecture/04_OPENAPI.yaml).
- **Observability & CI** — structured single-line JSON logging with redaction, request IDs minted at the edge and echoed as `X-Request-Id`, Sentry errors-only (inert until `SENTRY_DSN`), a daily maintenance cron (`/api/cron/maintenance`) and the backup report channel; GitHub Actions `verify.yml` (typecheck · lint · tests · migration diff) + `security.yml` (gitleaks, dependency audit).
- **Sales research page** — the login-gated `/family/research`: per-piece price ranges in both age scenarios (as-antique vs as-new-build), Bandung places with consignment/buyout terms, ranked channels and destinations, condition adjuster. Family-private by design.
- **Data out** — per-item photo ZIP downloads (originals, Cataloged onward; `<piece>.zip` carrying `<piece>-1.jpg`, `<piece>-2.jpg`, …), the `npm run backup` command (`backups/<date>-01/` folder — same-day reruns `-02`, `-03`, … — database SQL + every photo in a readable per-piece folder, each file named after the piece, `.txt` record included), and `npm run export-flat` to flatten the newest backup into one folder named after each piece's Indonesian title.

## Tech Stack

| Layer | Technology | Version |
| --- | --- | --- |
| Language | TypeScript | ^5 |
| Runtime | Node.js | 20+ |
| Framework | Next.js (App Router, Server Actions, Turbopack, `cacheComponents`) | 16.4.3 |
| UI library | React / React DOM | 19.3.0 |
| Database | PostgreSQL (Docker locally, Neon in production) | 17 |
| ORM | Prisma (driver-adapter mode via `@prisma/adapter-pg` + `pg`) | ^7.10.1 / ^8.23.1 (pg) |
| Styling / UI | Tailwind CSS (via `@tailwindcss/turbopack`), shadcn CLI, Base UI (`@base-ui/react`), lucide-react, class-variance-authority, tw-animate-css | Tailwind ^4, shadcn ^4.22.1, base-ui ^1.9.0, lucide ^1.61.0 |
| Animation | GSAP (SideRays hero effect) | ^3.15.0 |
| Vendored UI | react-bits components via the shadcn CLI (AccordionGallery, Masonry, ScrollStack) + @hugeicons icons | — |
| Media | Cloudinary (direct signed REST upload — no SDK), derived URL variants | — |
| Packaging | JSZip (listing kits, API export ZIPs) | ^3.10.2 |
| Errors | Sentry (@sentry/nextjs, errors-only, env-gated) | — |
| Testing | Vitest (real test database, no mocked app logic) | ^5.0.5 |
| CI | GitHub Actions: `verify.yml` (typecheck · lint · tests · migration diff), `security.yml` (gitleaks + dependency audit) | — |
| Tooling | ESLint + eslint-config-next, tsx (seed), dotenv | ESLint ^9, tsx ^4.23.15 |
| Hosting | Vercel (region `sin1`, daily maintenance cron) + Neon Postgres + Cloudinary | — |

## Quickstart

### Prerequisites

- **Node.js 20+**
- **Docker Desktop** (local PostgreSQL)
- A free **Cloudinary** account (photos); optional — everything except photo upload works without it

### Setup

```bash
# 1. Install dependencies (postinstall also generates the Prisma client)
npm install

# 2. Configure environment
cp .env.example .env        # then edit if your ports/credentials differ

# 3. Start PostgreSQL (creates antiques_dev; the init script adds antiques_test)
docker compose up -d

# 4. Apply the committed schema migrations
npm run db:migrate

# 5. Create the first Owner account (no public signup exists)
npm run db:seed

# 6. Start the dev server
npm run dev
```

Open http://localhost:3000 for the public Showcase, http://localhost:3000/family/login for the cockpit. Sign in with the seeded Owner (`SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` from `.env`, defaults `owner@antiques.local` / `antiques-owner-1`).

### Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (local Docker or Neon pooled URL) |
| `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` / `SEED_OWNER_NAME` | First Owner account created by `npm run db:seed` (idempotent upsert; never overwrites) |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Photo storage; unset = photo upload disabled with a clear error, everything else works |
| `TEST_DATABASE_URL` | Test suite database (default `postgresql://antiques:antiques@localhost:5432/antiques_test`) |
| `CRON_SECRET` | Shared secret for `/api/cron/*` (maintenance, backup-report); unset = the local backup skips the platform report |
| `SENTRY_DSN` | Optional; unset = Sentry stays inert |
| `SHADOW_DATABASE_URL` | CI migration-diff target (set as a GitHub secret, not local) |
| `OFFSITE_REMOTE` / `AGE_RECIPIENT` | Optional offsite backup copy (built, unconfigured — family decision pending) |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server (Turbopack) |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` / `npm run test:watch` | Vitest once / on change (Postgres container must be up; migrations are applied to `antiques_test` automatically at startup) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:migrate` | `prisma migrate dev` (local development) |
| `npm run db:deploy` | `prisma migrate deploy` (production) |
| `npm run db:seed` | Create/keep the first Owner + seed forwarder rates (`tsx prisma/seed.ts`) |
| `npm run backup` | Family-data backup to `backups/<date>-01/` (same-day reruns: `-02`, `-03`, … — database SQL via dockerized pg_dump + readable per-piece photo folders, every file named after the piece) — needs `DATABASE_URL` (Neon) in the environment; see `RUNBOOK.md` |
| `npm run export-flat` | Flatten the newest `backups/<date-NN>/` into `exports/flat-<date-NN>/` (git-ignored) — every photo and text record renamed after the piece's Indonesian title; read-only over the backup |

### Deploy (Vercel + Neon, both free tier)

The app is already deployed at https://antiques-nine.vercel.app; deploys go
`git push` + `npx vercel --prod --yes` (plus `DATABASE_URL="<neon pooled>" npm run db:deploy`
when migrations were added). For a fresh deployment from scratch:

1. Create a Neon project; copy the pooled connection string.
2. Create a Cloudinary account; copy cloud name / API key / secret.
3. Import the repo into Vercel (auto-detected as Next.js; `postinstall` runs `prisma generate`). Region is pinned to `sin1` in `vercel.json`.
4. Set `DATABASE_URL` + the three `CLOUDINARY_*` variables in Vercel project settings.
5. From your own machine: `npm run db:deploy` and `npm run db:seed` against the Neon URL (seed with the real Owner's email and a long random password — they land only in the database).

## Project Directory Layout

```
antiques/
├── prisma/
│   ├── schema.prisma            # 19 models, 6 enums (single source of truth)
│   ├── migrations/              # committed SQL migrations
│   └── seed.ts                  # first Owner upsert + forwarder-rate seed
├── src/
│   ├── proxy.ts                 # edge gate for /family/* (cookie presence only)
│   │                            #   + request-ID mint/propagation (X-Request-Id)
│   ├── app/
│   │   ├── (showcase)/          # PUBLIC surface (ADR-0004)
│   │   │   ├── page.tsx         # landing: hero, Top-5 accordion, Collection cards
│   │   │   ├── ledger-masonry.tsx  # the react-bits Masonry card wall
│   │   │   ├── piece/[id]/      # /piece/<slug> detail pages (photos, story)
│   │   │   ├── category/[slug]/ # /category/<slug> numbered piece pages (ScrollStack)
│   │   │   ├── site-navbar.tsx, language-toggle.tsx, theme-toggle.tsx
│   │   │   ├── top-picks-accordion.tsx, whatsapp-button.tsx, photos.tsx
│   │   │   └── category-meta.ts
│   │   ├── family/              # OWNER COCKPIT (session-gated)
│   │   │   ├── page.tsx, home-sections.tsx   # Ledger home + Catalog
│   │   │   ├── login/           # sign-in (lockout after 5 failures)
│   │   │   ├── items/new/       # Record an Item
│   │   │   ├── items/[id]/      # dossier: item/lifecycle/listing/valuation/
│   │   │   │                    #   social forms + listing-kit + photos-zip routes
│   │   │   ├── clearance/       # SKBCB needs-clearance checklist
│   │   │   ├── export/          # batch listing-kit ZIPs (+ download route)
│   │   │   ├── research/        # sales-research page (login-gated, family-private)
│   │   │   ├── sales/           # recorded sales
│   │   │   └── settings/        # pricing, showcase identity, social platforms, API access
│   │   ├── api/                 # NON-UI SURFACES
│   │   │   ├── v1/              # REST API (ADR-0005): items, photos, transitions,
│   │   │   │                    #   sale, comparables, valuations, listings,
│   │   │   │                    #   marketplaces, forwarder-rates, pricing/showcase
│   │   │   │                    #   settings, social-posts, exports, showcase
│   │   │   ├── health/          # /api/health (public readiness + staleness)
│   │   │   └── cron/            # maintenance (purges, staleness watch, 03:00 daily)
│   │   │   │                    #   + backup-report (platform-side backup truth)
│   │   └── layout.tsx, not-found.tsx, globals.css
│   ├── components/              # AccordionGallery, Masonry, ScrollStack, SideRays,
│   │                            #   app-nav, ui/ (shadcn)
│   ├── lib/                     # THE APP: domain modules, one seam per concern.
│   │                            #   Since ADR-0005 each write domain keeps its
│   │                            #   use-cases in write-service.ts; actions.ts
│   │                            #   (cockpit forms) and the /api/v1 routes are
│   │                            #   thin adapters over it.
│   │   ├── db.ts                # Prisma client singleton (PrismaPg adapter)
│   │   ├── revalidate.ts        # cache tags + invalidation trio, spelled once
│   │   ├── logger.ts            # structured single-line JSON logs, redaction list
│   │   ├── request-id.ts        # X-Request-Id readers/propagation
│   │   ├── auth/                # actions, session (SHA-256 tokens), scrypt2
│   │   │                        #   passwords + upgrade-on-login, sign-in lockout,
│   │   │                        #   api-tokens (mint/revoke), api-auth, api-scopes
│   │   ├── api/                 # the API's machinery: guard (principal+scope),
│   │   │                        #   problem (RFC 9457), body (strict JSON 422),
│   │   │                        #   idempotency, rate-limit (per-kind windows),
│   │   │                        #   audit (TOKEN-actor rows), error-mapping, etag
│   │   ├── catalog/             # item CRUD, category templates, validation, slugs
│   │   ├── lifecycle/           # enforced ItemState transitions + history writes
│   │   ├── valuation/           # comparables, valuation history, sold-search links
│   │   ├── listings/            # listings, drafts, price-floor math
│   │   ├── sales/               # recording the Sale (marks Item Sold)
│   │   ├── shipping/            # forwarder rates, pure estimate math, seed
│   │   ├── export/              # JSZip listing kits + per-item photos ZIP +
│   │   │                        #   api-export.ts (ZIPs over the API) + flat.ts
│   │   │                        #   (flat-export builder)
│   │   ├── backup/              # pure backup plan builder (the command shell is scripts/backup.ts)
│   │   ├── health/              # /api/health service (staleness, lastBackupAt)
│   │   ├── research/            # typed sales-research dataset behind /family/research
│   │   ├── social/              # posting log + platform drafts
│   │   ├── showcase/            # public-items wall ("use cache"), settings, i18n, links
│   │   ├── photos/              # Cloudinary signed uploads + derived variants
│   │   ├── attention.ts         # Ledger home derived rows (counts, not tasks)
│   │   └── *.test.ts            # colocated suites against a real test DB
│   ├── generated/prisma/        # Prisma client output (do not edit)
│   └── test/browser-transport.ts# shared Next.js transport mocks for tests
├── tests/api/                   # API-era suites: contract, error shapes, authz
│                                #   sweep, write-surface routes (Cloudinary stubbed)
├── docker/
│   └── initdb/01-create-test-db.sh
├── docker-compose.yml           # postgres:17-alpine, dev + test databases (loopback only)
├── next.config.ts               # cacheComponents, 12mb server-action body limit, security headers
├── vercel.json                  # region sin1 + daily maintenance cron
├── vitest.config.ts             # node env, global setup, fileParallelism: false
├── scripts/backup.ts            # the npm run backup command shell (plan → pg_dump + downloads)
├── scripts/export-flat.ts       # the npm run export-flat command shell
├── RUNBOOK.md                   # operating manual: run, test, deploy, backup/restore,
│                                #   add a category, script the API (§8)
└── docs/
    ├── adr/0001..0005           # cockpit-not-marketplace, export gate, one role,
    │                            #   public showcase, REST API v1
    ├── architecture/            # target-architecture pack 00–16 + 04_OPENAPI.yaml
    │                            #   (the machine-readable API contract)
    └── agents/                  # issue tracker, triage labels, domain docs
```

## Domain Language & Decisions

Vocabulary lives in [`GLOSSARY.md`](GLOSSARY.md) (Item, Owner, Marketplace, Price Floor, SKBCB, API Token, …). Binding architecture decisions live in [`docs/adr/`](docs/adr): ADR-0001 (seller's cockpit, not a marketplace platform), ADR-0002 (export-compliance gate), ADR-0003 (one role — Owner), ADR-0004 (public Showcase landing page), ADR-0005 (REST API v1). The system blueprint is [`ARCHITECTURE.md`](ARCHITECTURE.md).
