# 14 — Phase 1 Execution Plan: CI + Hardening Batches A–F as Sequential PRs

**Date:** 2026-11-07 · **Source of truth:** `Security-Hardening.md` (repo root, local) owns the batch *content* — every change, message string, and test listed below comes from it. This file adds the **PR sequencing, per-PR acceptance, and rollback**. On any conflict, `Security-Hardening.md` wins.
**Execution note (2026-11-28):** EXECUTED — CI (verify.yml + security.yml) and all six batches A–F shipped (see git history; Batch D, the completeness lock, was the one flagged behavior change). The plan's P2002-friendly-errors discrepancy was superseded by the Phase 4 idempotency design (same key+body replays; unique-constraint losers 409).

**PR framing:** the repo's habit is one-commit-per-batch straight to main. Now that CI exists, each unit below should be an actual branch + PR (private personal repo — previews work); if the Owner prefers the old habit, each PR maps 1:1 to a commit + deploy and nothing else changes. Either way: **tests-first, one unit per PR, full gate per unit** (`vitest run` → `tsc --noEmit` → `lint` (5 pre-existing notes only) → `build` → commit → push → `npx vercel --prod --yes` → smoke), CHANGELOG same-day entry per batch.

> **One label correction:** the review order named PR 5 "(Headers, Hygiene, Friendly P2002 errors)". Batches B/D/F are actually **Security response headers / Catalog integrity (the one flagged behavior change) / Backup & local hygiene** — "Friendly P2002 errors" is not part of any batch (checked the plan's Deferred list too). If that meant mapping Prisma P2002 unique-violations to friendly messages, that is *new scope* — it gets its own ticket decision, not silent folding into PR 5.

---

## PR 1 — CI Pipeline Setup

**Title:** `ci: verify pipeline (typegen→tsc, lint, vitest, build) + security scans + OpenAPI lint`

**Scope (new files only, zero app code):**
- `.github/workflows/verify.yml` — on push/PR: typecheck (`npx next typegen` **before** `tsc --noEmit` — the route-gotcha), lint, `vitest run` against a `postgres:18-alpine` service container (`TEST_DATABASE_URL` → it, `core.autocrlf false` checkout so migration checksums can't drift), `next build`, `@redocly/cli lint docs/architecture/04_OPENAPI.yaml` (the spec already exists — lint it from day one).
- `.github/workflows/security.yml` (or jobs in the same file) — `gitleaks` secret scan; `npm audit --omit=dev` failing on high/critical runtime deps only.
- `.github/dependabot.yml` — weekly npm version PRs + alerts.

**Acceptance criteria:**
- All jobs green on the PR and on main; test job runs the 211 suites against the service DB (Docker Desktop not needed for CI).
- Runtime ≤ ~10 min; a deliberately broken test on a scratch branch fails the run (verify the gate actually gates once).
- Dependabot enabled; gitleaks full-history scan run once clean.

**Rollback plan:** delete/revert the workflow files. Zero production impact — nothing deploys differently.

---

## PR 2 — Batch A: Sign-in defenses (the ONLY DB-touching PR)

**Title:** `auth: scrypt2 hash upgrade-on-login + sign-in lockout (hardening batch A)`

**Scope:**
- `src/lib/auth/password.ts` — new format `scrypt2$<salt>$<hash>` with N=2¹⁶, r=8, p=1, `maxmem: 96 MiB`; `verifyPassword` becomes a scheme parser (`scrypt` → legacy defaults, `scrypt2` → new params, anything else → fail closed).
- `src/lib/auth/actions.ts` — transparent upgrade-on-login (successful legacy verify → re-hash + persist, try/catch-wrapped); lockout policy: 5 failures → `lockedUntil = now + 15 min`, counter resets on lock and on success, cheap rejection while locked (no scrypt burn; unknown emails keep the dummy burn); **A3** invite caps.
- `src/lib/showcase/actions.ts` — **A3** cookie flags.
- `prisma/schema.prisma` + migration `sign_in_lockout` — `User.failedSignIns Int @default(0)`, `User.lockedUntil DateTime?` (expand-only; `npx prisma generate` after — repo gotcha).
- Tests: new `src/lib/auth/password.test.ts` (legacy verify, scrypt2 verify, wrong-password, malformed fail-closed, differs-from-legacy) + `actions.test.ts` round-trips (lock/unlock/reset, upgrade leaves `scrypt2$` and next sign-in still works).

**Acceptance criteria:**
- All new + existing suites green; full gate; **`db:deploy` to Neon BEFORE deploy** (pooled URL), migration recorded in `_prisma_migrations`.
- Live smoke: sign-in works; 5 wrong attempts → lock message, immediate cheap rejection; a family member's next sign-in upgrades their hash (DB check: starts `scrypt2$`).

**Rollback plan:** Vercel instant rollback — safe because the migration is expand-only (old code runs on new schema; the new columns are inert to it) and `verifyPassword` still reads legacy hashes. No data rollback exists or is needed.

---

## PR 3 — Batch C: Input caps & consistency

**Title:** `catalog/valuation: input caps, ASCII currency folding, date-slack alignment (hardening batch C)`

**Scope:**
- `src/lib/catalog/validation.ts` — 500-char cap on `nameAlt`/`conditionNotes`/`provenance`/`provenanceAlt`; numeric attribute upper bound (`> 1_000_000` rejected — kills the Infinity floor-math path).
- `src/lib/valuation/actions.ts` — notes cap (500), 14 h future-date slack aligned with sales/social (correctness fix: no more false rejection of "sold today" before 07:00 WIB), URL pattern `^https?://\S+$` (aligned with social).
- `src/lib/photos/cloudinary.ts` — `photoUploadProblem` rejects `image/svg+xml` before the prefix check.
- `src/lib/catalog/display.ts` — shared `parseCurrencyCode(raw)` (`/^[A-Za-z]{3}$/` on the RAW value, then ASCII `toUpperCase()`); adopted in listings/sales/valuation consumers.
- `src/lib/sales/actions.ts`, `src/lib/social/actions.ts` — `const FUTURE_DATE_SLACK_MS` named constant with the UTC+7 comment (kept module-local).
- Tests: caps, numeric bound, SVG rejection, İ/K currency-fold rejections, slack boundary (now / +13 h / +15 h), whitespace URL, notes cap.

**Acceptance criteria:** all listed tests green + full gate; messages use the plan's exact wording style.

**Rollback plan:** validation tightening only — no migration, no data risk. Revert commit / Vercel rollback; nothing to clean up.

---

## PR 4 — Batch E: Export & photo resilience

**Title:** `photos/export: transactional photo cap, atomic cataloging, kit + size caps (hardening batch E)`

**Scope:**
- `src/lib/catalog/actions.ts` — `addPhotos`: uploads stay **before** the transaction (network must not hold a DB connection), then an interactive `$transaction` re-counts and `createMany`s; over-cap → `PhotoCapError` → best-effort `destroyItemPhoto` on just-uploaded orphans → friendly error. `catalogItem`: interactive transaction re-reads item + photo count **inside** the tx — the completeness decision and the commit become atomic.
- `src/lib/export/kit.ts` + `src/app/family/items/[id]/listing-kit/route.ts` — `buildCategoryKit` gains `EXPORT_MAX_ITEMS = 100` count check → route returns `400` with the plan's message (route-side check, smallest diff).
- `fetchPhotoBytes` — reject by `content-length` > `MAX_PHOTO_BYTES` → `null` (callers already handle null).
- `src/lib/shipping/estimates.ts`, `src/lib/listings/floors.ts` — `Number.isFinite` guards → `null` (renderers show "—"); belt-and-braces behind Batch C's numeric cap.
- Tests: direct-insert 10 photos + `addPhotos 1` → refused + stubbed destroy called for the orphan; atomic cataloging; kit 400 at >100; oversized content-length → null; floor math stays finite with 1e6 values.

**Acceptance criteria:** all listed tests green + full gate; manual smoke of one listing-kit download.

**Rollback plan:** no migration. Revert / Vercel rollback. The new refusals (cap/kit) are the intended behavior; reverting returns the previous leniency with no data effects.

---

## PR 5 — Batches B + D + F (three commits in one PR; **D is the flagged behavior change**)

**Title:** `hardening batches B+D+F: security headers, catalog completeness guard, backup hygiene`

**Scope:**
- **B — Security response headers** (`next.config.ts` `headers()`, all routes): `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. No CSP (deliberately deferred — nonce design task). Pure config; a comment states why each header exists.
- **D — Catalog integrity** (THE behavior change — flagged): `updateItem` refuses edits that leave a non-DRAFT item incomplete (`missingForCataloged` reused — no new logic); `removePhoto` refuses to take a live (non-DRAFT) item below 1 photo; already-incomplete items refuse edits until gaps are filled (same pattern as the export gate's third seam — deliberate). SOLD-item photo removal stays allowed on purpose.
- **F — Backup & local hygiene:** `scripts/backup.ts` — `mkdir {mode: 0o700}`, `writeFile {mode: 0o600}` (database.sql holds scrypt hashes); **pgpass instead of argv**: temp file `0o600` + second docker mount + `PGPASSFILE`, `--dbname` becomes the password-less form (existing error-path redaction then covers the temp path; Windows temp mounting reuses the drive-path rewrite helper); `docker-compose.yml` binds `127.0.0.1:5432:5432`; `RUNBOOK.md` gains the `npm ci` line.

**Acceptance criteria:**
- D's tests green: edit dropping a required attribute on CATALOGED → refused, message names the field; keep-complete edit succeeds; `removePhoto` to 0 on CATALOGED → refused; on DRAFT → fine; on SOLD → still allowed.
- B verified post-deploy: `curl -sI https://antiques-nine.vercel.app` shows all five headers.
- F verified **against the LOCAL docker DB first** (established rule — never smoke production tools on production): `npm run backup` fills `backups/<date>-NN/`, `ls -l` shows 0o700/0o600 permissions, dump content matches previous format — only then is a production backup run trusted again.
- Full gate; CHANGELOG entries for B, D, F.

**Rollback plan:** three independent commits — revert any one without the others. B/F reverts are harmless; D's revert restores previous leniency (no data effects). Vercel instant rollback covers a deployed bad batch.

---

## Execution-day checklist (after all PRs merge)

From `Security-Hardening.md`, restated as the PR sequence's final gate:

1. Every PR: tests-first → full gate → merge → deploy → smoke → CHANGELOG.
2. Batch A: `db:deploy` first, live lockout + hash-upgrade checks.
3. Batch F: local backup smoke before trusting production backups.
4. Final: `git status` clean, local == origin, latest Vercel deployment Ready, **six same-day CHANGELOG entries** (A, C, E, B, D, F), 211+ suites green in CI.
5. Update `00` §12 with any new facts learned (e.g. maxmem behavior on Vercel's memory tier).

## Sequencing rationale

CI **before everything** (no batch lands unread); Batch A **while the session is fresh** (it needs the Neon URL and is the only risky merge); C **before E** (C's numeric cap feeds E's finite guards); B/D/F **last** with D flagged and independently revertable. Total: five PRs, one DB migration, one deliberate behavior change, zero code written before its test.
