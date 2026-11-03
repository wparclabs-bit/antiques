# Antiques

A web application for an Indonesian family selling inherited antiques abroad,
in two halves in one deployment:

- **Public Showcase** (`/`) — buyers browse the collection freely: bilingual
  EN·ID landing with the hero, category walls, `/piece/<slug>` detail pages,
  Top-6 highlights, WhatsApp request buttons, dark mode. Buyers never log in
  and never transact here — they reach the family on WhatsApp and buy on
  external marketplaces.
- **Owner Cockpit** (`/family`) — where the family runs the trade: catalog
  every item with photos, price it with recorded evidence, respect Indonesia's
  export law (SKBCB), produce ready-to-paste listings for eBay / Etsy /
  Tokopedia, record sales, and ship via forwarder rate tables.

**v1 released 2026-11-04.** Every account is an **Owner** with full rights
(ADR-0003); there is no public signup.

## Stack

- **Next.js 16** (App Router, TypeScript, `cacheComponents`) — pages and
  Server Actions
- **PostgreSQL** via **Prisma 7** (driver-adapter setup with `@prisma/adapter-pg`)
- **Tailwind CSS 4** + shadcn-style UI on Base UI
- **Cloudinary** — photo storage; every other size is a derived URL, not a
  stored copy
- **Vitest** — 186 tests calling the Server Actions layer against a real
  test database
- Local databases run in **Docker**; production is **Vercel** (region `sin1`)
  + **Neon** Postgres

## Run the app (local development)

Prerequisites: Node.js 20+ and Docker Desktop.

```bash
npm install                # also generates the Prisma client
cp .env.example .env       # first time only; add Cloudinary keys for photos
docker compose up -d       # local PostgreSQL (dev + test databases)
npm run db:migrate         # create the schema
npm run db:seed            # create the first Owner account
npm run dev                # http://localhost:3000
```

Sign in at `/family/login` with the seeded Owner (`SEED_OWNER_EMAIL` /
`SEED_OWNER_PASSWORD` from `.env`). Invite further family members — they are
also Owners — from **Settings** on the cockpit.

## Run the tests

The PostgreSQL container must be running; the suite applies migrations to
`antiques_test` automatically.

```bash
npm test             # 186 tests, ~30 s
npm run test:watch   # re-run on file changes
```

Tests drive the domain modules' seams directly (no mocked app logic); the
only mocks are Next.js runtime transport and, in photo tests, the Cloudinary
HTTP endpoint. Suites run sequentially against one shared test database.

## Other commands

| Command | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript, no output means clean |
| `npm run lint` | ESLint |
| `npm run build` / `npm start` | Production build / serve |
| `npm run db:deploy` | Apply committed migrations (production) |
| `npm run db:seed` | Create/keep the first Owner + seed forwarder rates |
| `npm run backup` | **Family-data backup** — see below |

## Back up the family data (run on your PC)

```bash
DATABASE_URL="<neon pooled url>" npm run backup
```

Writes `backups/<date>-01/` (a second run the same day becomes `-02`, then
`-03`, …): `database.sql` (the whole production database as standard SQL)
plus `photos/` — one readable folder per piece where every file is named
after the piece: its `.txt` record (names, both stories, condition,
dimensions), original-quality photos, SKBCB certificate scans; the showcase
hero sits in its own `_showcase` folder. Old backups are never overwritten;
`backups/` never enters git. The live site is untouched — this is a copy.

## Deploy

The app is live at https://antiques-nine.vercel.app. Redeploys:

```bash
git push
npx vercel --prod --yes
```

If a deploy added migrations, also:
`DATABASE_URL="<neon pooled url>" npm run db:deploy`.
The Neon pooled connection string lives in the Neon console (Connect →
**Pooled**), is pasted per use, and is never stored in the repo.

## Documentation map

| Document | What it holds |
| --- | --- |
| [`RUNBOOK.md`](RUNBOOK.md) | Operating the app: run, test, deploy, backup/restore, add a category |
| [`README-REPO.md`](README-REPO.md) | Onboarding: full stack table, env vars, directory tree |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Module boundaries, data model, request lifecycles |
| [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) | Architecture style, diagrams, external integrations & failure modes |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed for users, newest first |
| [`.scratch/ROADMAP.md`](.scratch/ROADMAP.md) | Where the project is and what's next |
| [`GLOSSARY.md`](GLOSSARY.md) | Domain vocabulary (Item, Showcase, Price Floor, SKBCB, …) |
| [`docs/adr/`](docs/adr) | Binding decisions (ADR-0001 … 0004) |

## Domain language

The vocabulary lives in [`GLOSSARY.md`](GLOSSARY.md). The binding decisions:
ADR-0001 (seller's cockpit, not a marketplace), ADR-0002 (export-compliance
gate), ADR-0003 (one role — Owner), ADR-0004 (public Showcase landing page).
