# Runbook — Antiques

The short manual: how to run, test, deploy, back up, and extend the app,
so nobody needs archaeology. (Deeper background: `README-REPO.md`,
`ARCHITECTURE.md`, `SYSTEM_DESIGN.md`; progress in `CHANGELOG.md` and
`.scratch/ROADMAP.md`.)

**Live site:** https://antiques-nine.vercel.app — public Showcase at `/`,
family cockpit at `/family` (login required; every account is an Owner —
ADR-0003).

---

## 1. Run the app on your PC

```
docker compose up -d          # start the local Postgres (Docker Desktop must be on)
copy .env.example .env        # first time only; fill in Cloudinary keys for photos
npm install                   # first time only (also generates the Prisma client)
npm run dev                   # http://localhost:3000
```

Create the first login (first time only): `npm run db:seed` — it reads
`SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` from `.env`.

## 2. Run the tests

```
docker compose up -d          # the tests need the local Postgres
npm test                      # 186 tests, ~30 seconds
```

If tests fail with "Can't reach database server at localhost:5432",
Docker Desktop is not running. Suites run one file at a time against one
shared test database (`antiques_test`) — that is by design, not a hang.

## 3. Deploy

```
git push                      # keep GitHub current
npx vercel --prod --yes       # ship to https://antiques-nine.vercel.app
```

If a deploy changed the schema (a new folder under `prisma/migrations/`),
apply it to production **before or right after** deploying:

```
DATABASE_URL="<neon pooled url>" npm run db:deploy
```

The Neon connection string lives in the Neon console (project → Connect →
**Pooled**). It is pasted per use and never stored in the repo.

## 4. Back up the family data (run on your PC)

```
DATABASE_URL="<neon pooled url>" npm run backup
```

Writes `backups/<today>-01/` (a second run the same day becomes `-02`, then
`-03`, …): `database.sql` (full production database, standard SQL) +
`photos/` (one folder per piece — every file inside is named after the
piece: its `.txt` record + original-quality photos and certificate scans;
the showcase hero sits in its own `_showcase` folder) + `index.txt`. Old
backups are never overwritten; `backups/` never enters git. Run it
regularly — it is the family's safety copy.

Restore (when it matters): install PostgreSQL, then
`psql -d <newdb> -f backups/<date>-01/database.sql` (whichever dated folder
you're restoring).

## 5. Add a category later

Adding e.g. `TEXTILES` is a small, fixed four-step change:

1. **Schema**: add the value to `enum ItemCategory` in `prisma/schema.prisma`.
2. **Migration**: hand-write `prisma/migrations/<timestamp>_add_textiles/migration.sql`
   with `ALTER TYPE "ItemCategory" ADD VALUE 'TEXTILES';`, then
   `DATABASE_URL="<neon pooled url>" npm run db:deploy` and `npx prisma generate`.
3. **Template**: add the category's fields to the table in
   `src/lib/catalog/categories.ts` (this drives the edit form, validation,
   and the detail page — and the backup's per-piece text record).
4. **Labels & icon**: add the EN/ID labels in `src/lib/showcase/i18n.ts`,
   an icon in the showcase's category-meta module, and the two test-fixture
   maps in `src/lib/catalog/*.test.ts` (the compiler points at them).

An empty category hides itself on the Showcase automatically and reappears
with its first Cataloged piece.

## 6. Verify a fresh checkout (release test)

Clone the repo somewhere new, then: `npm install` → `docker compose up -d`
→ `npm test`. Green from a clean clone = the repo carries everything it
needs (this is ticket 09's fresh-clone check).
