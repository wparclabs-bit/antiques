# 07 — Reliability Plan

**Date:** 2026-11-06 · Baseline 2.5/5 (`01_MATURITY` §3.5). The system's reliability instinct is good (backup tooling, expand-minded deploy habits); what's missing is **declared numbers, rehearsed recovery, and dependency discipline**.

## 1. Timeouts

| Dependency | Timeout | Where |
| --- | --- | --- |
| Neon (Prisma/pg adapter) | connect 10 s, statement 15 s (reads) / 30 s (writes) via adapter options | `db.ts` — one place, Phase 2 |
| Cloudinary upload/delete | 30 s, `AbortSignal` on the request | `photos/cloudinary.ts`, Phase 2 |
| Cloudinary fetch (export/zip photo bytes) | 20 s per asset, overall export deadline 60 s | `export/kit.ts` — deadline shipped as part of Phase 4 API; cockpit handlers can adopt the same constant |
| Server Action body | 12 MB cap (already set in `next.config.ts`) | keep |
| Vercel function wall clock | export/upload handlers declare `export const maxDuration = 60` + `runtime = "nodejs"` (platform default ~10 s; Hobby ceiling 60 s) | file `03` §7; backup stays on the PC |
| API request body (Phase 4) | 4.5 MB Vercel ingress cap — not raisable by config; enforced `413 PAYLOAD_TOO_LARGE` before Cloudinary | file `03` §7 (the cockpit's 12 MB action cap is the UI path only) |

## 2. Retries

| Operation | Policy |
| --- | --- |
| Idempotent reads (GET pages/actions, API reads) | Framework/platform-level retry is fine; no app code |
| Neon transient errors (connection reset, cold start) | 1 retry after 300 ms jitter inside the Prisma adapter helper; Neon cold-start p95 makes a single retry erase most blips — no retry storm possible at this traffic |
| Cloudinary upload | 2 retries, exponential (1 s, 4 s), **only** on 5xx/network — never on 4xx (a 400 won't heal) |
| Photo fetch during export | 2 retries per asset; an asset that still fails is **reported in the zip's manifest** and the response stays 200 — partial kits beat failed kits for a family shipping boxes |
| Transitions/writes | **Never auto-retried** — they are state-changing; the idempotency mechanisms in §3 are the retry story |

## 3. Idempotency

Three layers, cheapest first:

1. **DB constraints as truth** (already in the schema — the best kind of idempotency): `Sale.itemId @unique` (sells once), `Item.slug @unique`, `Marketplace.name @unique`, `@@unique([forwarder, zone])`, `SocialPlatform.name @unique`. Violations surface as typed `409`s.
2. **Natural-key upserts**: `PUT /v1/forwarder-rates`, `PUT` singletons — repeated calls converge.
3. **`Idempotency-Key` header** for unsafe API writes (Phase 4): 24 h replay store, same-body → replay, different-body → `409` (full policy `03` §8). UI Server Actions don't need it: forms are user-paced, and Prisma double-submit guards are unnecessary at family scale.

## 4. Circuit breakers

**Recorded decision: not built.** A breaker pays when a dependency's failure poisons request queues; with serverless (fresh instances) and single-digit users, there is no queue to protect. What actually protects the UX is **degradation**: photo storage unconfigured already degrades gracefully (`isPhotoStorageConfigured` flag exists); a Cloudinary outage should (a) fail the upload with a typed message, (b) never block catalog text edits, (c) count toward the Cloudinary alert (`06` §10.5). If the family ever runs automated bulk imports (Phase 6), a two-state breaker (normal → cooldown 60 s after N consecutive failures) is the *maximum* justified machinery — noted here so nobody reaches for Resilience4j-style libraries.

## 5. Background jobs

One job, one clock — **daily maintenance cron** (`/api/cron/maintenance`, guarded by `CRON_SECRET`, Phase 2):

| Task | Detail |
| --- | --- |
| Purge expired sessions | `expiresAt < now - 7d` |
| Purge expired idempotency rows | Phase 4 table, age > 24 h |
| Cloudinary orphan report | dry-run compare, log only (write-prune is Phase 5, Owner-run) |
| Backup staleness check | newest manifest > 48 h → alert |
| Token sweep | mark expired API tokens (Phase 4) |

ASSUMPTION (register, file `00` §12): Vercel Hobby allows this as 1 of its limited cron jobs (daily granularity fits). Fallback if not: a GitHub Actions scheduled workflow (private repo, free) POSTs the cron endpoint with the secret — equally correct, zero Vercel dependency. The backup itself **stays on the family PC by design** (serverless would fight 113-photo exports; it's an ADR-worthy non-goal).

## 6. Export hardening

Shipped already: piece-named files, empty-zip → 404, `pieceBase()`/`fetchPhotoBytes()` dedup. Added by this plan:

- **Deadline** 60 s + per-asset timeout (§1) → `504` with a "split the selection" hint on the API route. The handler declares `maxDuration = 60` explicitly (file `03` §7) so the ~10 s platform default never truncates a kit mid-stream.
- **Per-asset failure tolerance** (§2): a dead Cloudinary asset degrades the kit, never kills it.
- **Size guard**: > 25 items per request → `422` (API); cockpit selection UI enforces the same constant.
- **Audit event** per run (`06` §8) — exports move sensitive data.
- Future (Phase 6 only): job-based `202 Accepted` + `GET /v1/exports/{id}` if kits outgrow sync — recorded, not built.

## 7. Cloudinary orphan reconciliation

Orphans arise because asset storage isn't transactional (file `00` §5): an upload can succeed while its row write fails, or a row delete can precede a failed asset delete.

- **Phase 2:** the cron's dry-run report — DB `Photo.publicId` set vs Cloudinary listing per folder (`antiques/items`, `antiques/certificates`, `antiques/showcase`); log both directions.
- **Phase 5:** an Owner-triggered `--apply` path (Settings → Maintenance button): deletes **asset-side orphans only** (unreferenced files — safe by construction, they have no row); DB rows without assets are surfaced for human decision (the photo may just need re-upload), never auto-deleted. Deletion is destructive; the human-in-the-loop is the control.

## 8. Backup restore drills

The backup exists (`backups/2026-11-04-01/`: 96K database.sql + 113 photos + 41 records, piece-named, sequenced folders) — but **restore has never been rehearsed**. The drill (first run Phase 2, then quarterly; ~30 min on the family PC):

1. `docker run postgres:18-alpine` (must be ≥ server version — known gotcha) with a scratch volume.
2. `psql < database.sql` into the scratch DB; row counts match the manifest (`06` §9).
3. Point a local `.env` at the scratch DB + photos folder; boot `npm run dev`; open the app: login, open an item, see photos, see a story.
4. Record in RUNBOOK: date, duration, anything that surprised. **A drill that fails or surprises becomes a ticket — that's the point of rehearsing.**
5. Success = "we know RTO from evidence, not hope" (§10).

## 9. Rollback strategy

Two layers, both already supported by the platform — the work is writing them down (RUNBOOK gets the procedure, Phase 2):

- **Code rollback:** Vercel instant rollback to the previous deployment (promote from deploy list). Safe **because** migrations follow expand/contract: new schema keeps old columns/tables until a later cleanup release, so the previous code version runs correctly against the current schema. Rule recorded: **never ship a contracting migration in the same release as the behavior change that needs it** — one release of overlap, always.
- **Data rollback:** no down-migrations (forward-only policy, file `08` §2). Mistaken writes are corrected with new writes; true data loss goes through the restore drill path. This is honest at family scale: "restore yesterday's backup" beats maintaining an untested down-migration theater.
- **Deploy badness detection:** smoke-check habit (already in norms) + §6/§10 alerts make a bad deploy loud within minutes.

## 10. Disaster recovery & targets

| Scenario | Path | RPO | RTO |
| --- | --- | --- | --- |
| Bad deploy | Vercel rollback | 0 (code only) | ~5 min |
| Bad migration / logical corruption | correct-forward writes; restore if unrecoverable | 24 h (daily backup) | ~1 h (assess + restore drill path) |
| Neon data loss / accidental wipe | restore from latest `backups/` + **Neon point-in-time restore** (verify retention on the free plan — ASSUMPTION ~1 day; paid history retention would tighten this) | 24 h backup / PITR window | ~1–2 h |
| Regional outage (sin1) | Neon + Cloudinary + DNS unaffected; Vercel platform incident = wait | n/a | provider SLA; family tolerance is high |
| Family PC loss | backups gain **encrypted offsite copy** (Phase 2: age/7z AES-256 → cloud drive; 3-2-1-lite) | 24 h | ~2 h |

**Declared targets:** RPO **24 h** (→ 6 h stretch if Neon PITR retention verifies well or the Owner buys history retention — an Owner cost decision, not an engineering one). RTO **4 h** for full restore, **5 min** for deploy rollback. These numbers are commitments to rehearse, not aspirations — the quarterly drill is what makes them true.

## 11. UNKNOWN / ASSUMPTION

- ASSUMPTION: Neon free-plan PITR retention ≈ 24 h. Verify before Phase 2 closes RPO.
- ASSUMPTION: Vercel Hobby cron allows the single daily job. Fallback documented (§5).
- UNKNOWN: family tolerance for paying Neon for longer history retention — Owner cost decision; plan proceeds on the free tier.
