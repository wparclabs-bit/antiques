# Antiques — Seller's Cockpit & Public Showcase

A private web application for an Indonesian family selling inherited antiques abroad, with a public-facing storefront. The family catalogs every Item, prices it with recorded evidence (comparables → valuation history), respects Indonesia's export law (SKBCB certificate gate), produces ready-to-paste marketplace listings (eBay / Etsy / Tokopedia), records sales, and ships via forwarder rate tables. Visitors see a bilingual (English / Indonesian) public Showcase — hero landing, category walls, per-piece pages, Top-6 picks — and request pieces over WhatsApp. Buyers never transact in this app. **v1 released 2026-11-04.**

**Core capabilities**

- **Catalog** — 12 categories driven by per-category attribute templates; drafts always save; a completeness gate controls Draft → Cataloged; up to 10 photos per item stored once on Cloudinary with derived size variants.
- **Valuation** — recorded comparables (sold prices for similar pieces), human-set valuation ranges kept as history, deterministic eBay/Etsy sold-search links.
- **Listings & price floor** — one item on many marketplaces; PLANNED → ACTIVE → ENDED statuses; a computed price floor (cost + margin + fee + cheapest eligible forwarder shipping/insurance).
- **Export compliance (SKBCB)** — 50+ year items cannot be listed internationally until both certificate number and certificate scan are recorded.
- **Sales & lifecycle** — recording a Sale marks the item Sold; every state entry is logged in an immutable LifecycleEvent history; sold pieces stay in the catalog forever.
- **Shipping** — owner-editable forwarder rate table (per-kg express / per-m³ sea), volumetric rules, insurance quoting.
- **Listing kits** — one ZIP per listing (copy-ready `listing.txt` + marketplace-sized photos), or category × marketplace batches with a manifest.
- **Social posting log** — drafts for Instagram/Story/Facebook plus a free-text log of where the family actually posted.
- **Public Showcase** — edge-cached, bilingual landing + `/piece/<slug>` pages, Top-6 highlight strip, WhatsApp request buttons, language and theme toggles.
- **Owner cockpit** — Ledger home with attention rows, searchable catalog, inventory views, clearance checklist, sales list, settings (pricing, showcase identity, social platforms, Top-6).
- **Sales research page** — the login-gated `/family/research`: per-piece price ranges in both age scenarios (as-antique vs as-new-build), Bandung places with consignment/buyout terms, ranked channels and destinations, condition adjuster. Family-private by design.
- **Data out** — per-item photo ZIP downloads (originals, Cataloged onward; `<piece>.zip` carrying `<piece>-1.jpg`, `<piece>-2.jpg`, …) and the `npm run backup` command: a `backups/<date>-01/` folder (same-day reruns: `-02`, `-03`, …) with the production database as standard SQL plus every photo in a readable folder per piece, each file named after the piece (its `.txt` record included).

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
| Media | Cloudinary (direct signed REST upload — no SDK), derived URL variants | — |
| Packaging | JSZip (listing kits) | ^3.10.2 |
| Testing | Vitest (real test database, no mocked app logic) | ^5.0.5 |
| Tooling | ESLint + eslint-config-next, tsx (seed), dotenv | ESLint ^9, tsx ^4.23.15 |
| Hosting | Vercel (region `sin1`) + Neon Postgres + Cloudinary | — |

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
│   ├── schema.prisma            # 15 models, 5 enums (single source of truth)
│   ├── migrations/              # committed SQL migrations
│   └── seed.ts                  # first Owner upsert + forwarder-rate seed
├── src/
│   ├── proxy.ts                 # edge gate for /family/* (cookie presence only)
│   ├── app/
│   │   ├── (showcase)/          # PUBLIC surface (ADR-0004)
│   │   │   ├── page.tsx         # landing: hero, Top-5 accordion, category walls
│   │   │   ├── piece/[id]/      # /piece/<slug> detail pages (photos, story)
│   │   ├── category/[slug]/  # /category/<slug> numbered piece pages (ledger)
│   │   │   ├── site-navbar.tsx, language-toggle.tsx, theme-toggle.tsx
│   │   │   ├── top-picks-accordion.tsx, whatsapp-button.tsx, photos.tsx
│   │   │   └── category-meta.ts
│   │   ├── family/              # OWNER COCKPIT (session-gated)
│   │   │   ├── page.tsx         # Ledger home (attention rows) + Catalog
│   │   │   ├── login/           # sign-in
│   │   │   ├── items/new/       # Record an Item
│   │   │   ├── items/[id]/      # dossier: item/lifecycle/listing/valuation/
│   │   │   │                    #   social forms + listing-kit + photos-zip routes
│   │   │   ├── clearance/       # SKBCB needs-clearance checklist
│   │   │   ├── export/          # batch listing-kit ZIPs (+ download route)
│   │   │   ├── research/        # sales-research page (login-gated, family-private)
│   │   │   ├── sales/           # recorded sales
│   │   │   └── settings/        # pricing, showcase identity, social platforms
│   │   ├── layout.tsx, not-found.tsx, globals.css
│   ├── components/              # AccordionGallery, SideRays, app-nav, ui/ (shadcn)
│   ├── lib/                     # THE APP: domain modules, one seam per concern
│   │   ├── db.ts                # Prisma client singleton (PrismaPg adapter)
│   │   ├── revalidate.ts        # cache tags + invalidation trio, spelled once
│   │   ├── auth/                # actions, session (SHA-256 tokens), scrypt passwords
│   │   ├── catalog/             # item CRUD, category templates, validation, slugs
│   │   ├── lifecycle/           # enforced ItemState transitions + history writes
│   │   ├── valuation/           # comparables, valuation history, sold-search links
│   │   ├── listings/            # listings, drafts, price-floor math
│   │   ├── sales/               # recording the Sale (marks Item Sold)
│   │   ├── shipping/            # forwarder rates, pure estimate math, seed
│   │   ├── export/              # JSZip listing kits + per-item photos ZIP + slug helper
│   │   ├── backup/              # pure backup plan builder (the command shell is scripts/backup.ts)
│   │   ├── research/            # typed sales-research dataset behind /family/research
│   │   ├── social/              # posting log + platform drafts
│   │   ├── showcase/            # public-items wall ("use cache"), settings, i18n, links
│   │   ├── photos/              # Cloudinary signed uploads + derived variants
│   │   ├── attention.ts         # Ledger home derived rows (counts, not tasks)
│   │   └── *.test.ts            # 16 colocated suites against a real test DB
│   ├── generated/prisma/        # Prisma client output (do not edit)
│   └── test/browser-transport.ts# shared Next.js transport mocks for tests
├── docker/
│   └── initdb/01-create-test-db.sh
├── docker-compose.yml           # postgres:17-alpine, dev + test databases
├── next.config.ts               # cacheComponents, 12mb server-action body limit
├── vercel.json                  # region sin1
├── vitest.config.ts             # node env, global setup, fileParallelism: false
├── scripts/backup.ts            # the npm run backup command shell (plan → pg_dump + downloads)
├── RUNBOOK.md                   # operating manual: run, test, deploy, backup, add a category
└── docs/
    ├── adr/0001..0004           # cockpit-not-marketplace, export gate, one role,
    │                            #   public showcase
    └── agents/                  # issue tracker, triage labels, domain docs
```

## Domain Language & Decisions

Vocabulary lives in [`GLOSSARY.md`](GLOSSARY.md) (Item, Owner, Marketplace, Price Floor, SKBCB, …). Binding architecture decisions live in [`docs/adr/`](docs/adr): ADR-0001 (seller's cockpit, not a marketplace platform), ADR-0002 (export-compliance gate), ADR-0003 (one role — Owner), ADR-0004 (public Showcase landing page). The system blueprint is [`ARCHITECTURE.md`](ARCHITECTURE.md).
