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
npm ci                       # first time only — the lockfile always wins
                              # (also generates the Prisma client)
npm run dev                   # http://localhost:3000
```

Create the first login (first time only): `npm run db:seed` — it reads
`SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` from `.env`.

### Forgot a password?

The in-app way (works whenever anyone can still sign in): **Settings →
Family → Change my password** (your own, needs the current one), or
**Reset a member's password** (picks a member, sets a new one, signs their
other sessions out). Hand passwords over in person — the app sends no email.

The emergency way (nobody can sign in at all) — a one-off script on this PC
with a Neon URL pasted per run, exactly like a backup:

1. Save this as `reset-pw.local.mts` **in the project root** (next to
   `package.json` — its relative imports resolve like `prisma/seed.ts`):

```ts
import { prisma } from "./src/lib/db";
import { hashPassword } from "./src/lib/auth/password";

const [, , email, password] = process.argv;
if (!email || !password || password.length < 8)
  throw new Error("usage: npx tsx reset-pw.local.mts <email> <newPassword 8+ chars>");

const user = await prisma.user.update({
  where: { email },
  data: { passwordHash: await hashPassword(password), failedSignIns: 0, lockedUntil: null },
});
console.log("Password reset for:", user.email);
```

2. From the project folder, run:

```
DATABASE_URL="postgresql://<pasted-neon-url>" npx tsx reset-pw.local.mts you@example.com "NewPassword123"
```

3. Sign in with the new password, then **delete the script** — never commit
   it. The URL is used for this one command and never stored. The reset also
   clears any sign-in lockout on the account.

> Why inside the project: Windows ESM refuses `D:\...` import paths in a
> script living elsewhere, and `pg` can't resolve `node_modules` from the
> temp folder. In the project root, imports resolve exactly like the seed.

## 2. Run the tests

```
docker compose up -d          # the tests need the local Postgres
npm test                      # ~260 tests, ~30 seconds
```

If tests fail with "Can't reach database server at localhost:5432",
Docker Desktop is not running. Suites run one file at a time against one
shared test database (`antiques_test`) — that is by design, not a hang.

## 3. Deploy

```
npm test                      # the full suite (Docker Desktop up first)
npx tsc --noEmit && npm run lint
npx next build                # LOCAL build — part of the ritual (2026-11-17):
                              #   `export const runtime` is illegal under
                              #   cacheComponents and only the build catches it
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

> On Windows, the backup folder's POSIX modes (0700/0600) are recorded but
> NTFS ACLs are what actually protect it — if the disk is shared, check the
> folder's ACLs too.

**Offsite copy (encrypted, automated)**: when two environment variables are
set — `OFFSITE_REMOTE` (an rclone remote, e.g. `gdrive:antiques-backups`)
and `AGE_RECIPIENT` (your age public key) — every backup run also packs the
folder into one zip, encrypts it with age, and uploads **only the encrypted
file** to Google Drive via rclone. The drive never sees plaintext. One-time
setup on this PC:
1. Install both tools: `winget install FiloSottile.age` and
   `winget install Rclone.Rclone`.
2. Make a key pair: `age-keygen -o age-key.txt` — the **public** line
   (`age1…`) goes into `AGE_RECIPIENT`; the private file goes into your
   password manager and nowhere else.
3. Configure rclone once: `rclone config` → new remote → Google Drive.
4. Add `OFFSITE_REMOTE` and `AGE_RECIPIENT` to `.env` (and to any
   production backup shell profile). Decrypt a copy later with:
   `age -d -i age-key.txt -o restored.zip <file>.age`.

**Sentry (errors only — decision of record 2026-11-07)**: the SDK is
installed and env-gated — it does nothing until `SENTRY_DSN` exists.
One-time setup: create a free account at sentry.io → new project (Next.js)
→ copy the DSN → `npx vercel env add SENTRY_DSN production` and add it to
`.env`. Uncaught errors then flow to Sentry with the request's
correlation id attached. No performance tracing, no session replay.

**Uptime pinger (decision of record 2026-11-07)**: UptimeRobot free,
5-minute interval, monitor = `https://antiques-nine.vercel.app/api/health`
(HTTP). Alerts land in your inbox when the pulse stops.

**Report channel (PR 13)**: every backup run also POSTs its manifest to
`/api/cron/backup-report` — the secret is `CRON_SECRET`, the same
generated secret the cron uses (copy it from %TEMP%\cron-secret.txt into
`.env`). That is how **/api/health**'s backup timestamp becomes platform
truth: the health endpoint reads the newest reported manifest, not the
PC's files. A failed report is a logged warning and never fails the
backup. The platform keeps the last 14 reports.

**Maintenance cron**: a daily Vercel cron (`/api/cron/maintenance`,
03:00 UTC, secret-gated by `CRON_SECRET`) purges expired sessions, checks
backup staleness, and runs a read-only Cloudinary orphan report — it never
deletes anything. If Vercel crons were ever unavailable, the fallback is a
GitHub Actions scheduled workflow POSTing the same endpoint with the same
secret (documented in docs/architecture/10 §2).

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

**Flat export (for sharing/browsing, 2026-11-16)**: to get every photo and
text record out of a backup into ONE folder — no subfolders, every file
named after the piece's readable Indonesian title plus the photo number —
run:

```
npm run export-flat                      ← flattens the newest backup folder
npm run export-flat -- 2026-11-04-01     ← flattens a specific run
```

It writes `exports/flat-<date-NN>/` (git-ignored, family-local like
`backups/`), reads only — the backup itself is never touched — and needs
no database or Docker. The showcase hero stays out; two pieces sharing a
title get `(2)` on the second one's files; anything unexpected in a piece
folder is skipped with a note instead of guessed at.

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

## 7. Rollback, incidents, and the restore drill (Phase 2)

**Rollback a bad deploy (5 minutes)**: Vercel dashboard → the project →
Deployments → the last good one → **Instant Rollback**. Safe because
migrations are add-only (expand/contract) — the previous code runs on the
new schema. After rolling back, fix or revert on main before redeploying.
**There is no "reverse migration"** — database rollbacks are the restore
path below.

**An incident, end to end**:
1. The family reports "something broke" — the error carries
   **X-Request-Id** (also in every log line).
2. Vercel dashboard → Logs → filter by that id → the failing action and
   its stack appear in seconds.
3. Decide: fix-forward (patch + deploy) or instant-rollback. When prod is
   broken, bias to roll back first.
4. Same-day CHANGELOG line; a .scratch ticket if the cause needs digging.

**Database restore (the drill path — rehearsed, not theoretical)**:
1. Verify integrity: the dump's sha256 must match the manifest next to it.
2. Scratch database: `docker exec antiques-db psql -U antiques -d antiques_dev
   -c "DROP DATABASE IF EXISTS antiques_drill; CREATE DATABASE antiques_drill"`
3. Restore: `docker exec -i antiques-db psql -U antiques -d antiques_drill
   -v ON_ERROR_STOP=1 < backups/<date>-NN/database.sql`
4. Verify: row counts per table against manifest.json — all must match.

**Restore drill #1 — PASSED 2026-11-07** (dump: backups/2026-11-07-04,
local docker DB): sha256 verified against the manifest; restore **0.4 s**,
zero replay errors; all five counted tables matched the manifest exactly
(User 2, Session 2, Item 1, LifecycleEvent 1, ShowcaseSetting 1);
surprises: none — the replay was clean end to end. Next drill: quarterly.

**RPO / RTO (declared 2026-11-07, from verified facts)**:
- **RPO 24 h** — the daily backup is the recovery plan. Neon's
  point-in-time restore (free plan, **6-hour retention**, verified by the
  Owner) is a bonus window, not the plan.
- **RTO 4 h** for a full restore (the drill path), **~5 min** for a deploy
  rollback.

## 8. Script the cockpit via the API (Phase 4)

The cockpit's business rules are reachable over HTTPS with a token minted
in **Settings → API access** (shown once, stored as a hash, revocable on
the spot). Tokens are scope-limited:

| Scope | What it unlocks |
| --- | --- |
| `catalog:read` | list/read items + photos + listings |
| `finance:read` | sales, comparables, valuations, cost basis |
| `catalog:write` | create/edit/delete items, photos, transitions, listings |
| `catalog:write` + `finance:read` | the money writes (sale, valuation, comparable) |
| `settings:write` / `export:run` | reserved for the parked Phase 4.4 tail |

**The dealer-trip flow** (PowerShell; `curl.exe`, never bare `curl`):

```powershell
$base = "https://antiques-nine.vercel.app/api/v1"
$token = "antq_v1_…"   # minted in Settings → API access

# Record the sale of a Reserved piece (becomes Sold; a second PUT is 409)
curl.exe -X PUT "$base/items/<itemId>/sale" `
  -H "Authorization: Bearer $token" -H "Content-Type: application/json" `
  -d '{\"amount\":\"1900000\",\"currency\":\"IDR\",\"marketplaceId\":\"<id>\",\"soldOn\":\"2026-11-16\"}'

# Set the price range + log the evidence
curl.exe -X POST "$base/items/<itemId>/valuations" -H "Authorization: Bearer $token" `
  -H "Content-Type: application/json" -d '{\"minAmount\":\"20000000\",\"maxAmount\":\"25000000\",\"currency\":\"IDR\"}'
curl.exe -X POST "$base/items/<itemId>/comparables" -H "Authorization: Bearer $token" `
  -H "Content-Type: application/json" -d '{\"source\":\"Bandung dealer\",\"soldOn\":\"2026-11-10\",\"amount\":\"22000000\",\"currency\":\"IDR\"}'
```

**Rules that keep scripts safe** (docs/architecture/03 §6–§11): every
error is problem+json with a `code` and the request id; unsafe POSTs may
carry an `Idempotency-Key` (≤128 chars) so a network retry replays instead
of duplicating; writes are limited to 30/min per token (`429` +
`RateLimit-*`); every write leaves one audit row naming the token; the
SKBCB export gate and the one-way state machine refuse with the same
strings the cockpit shows. Full wire contract: docs/architecture/04
(the OpenAPI file) + the PowerShell usage notes from the PR 3.4 session.
