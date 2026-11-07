# 13 — Step 2 Closure: Documentation & Decisions

**Date:** 2026-11-07 · **Status:** CLOSED — Owner accepted the direction.
**Decision of record:** [ADR-0005 — REST API v1 alongside Server Actions](../adr/0005-rest-api-v1.md) (promoted verbatim from this pack's file `02`).
**Next:** Step 3 = Phase 1 execution, per [`14_PHASE1_EXECUTION_PLAN.md`](14_PHASE1_EXECUTION_PLAN.md).

## 1. What was accepted

| Decision | Meaning in practice |
| --- | --- |
| **Option C — Hybrid** (ADR-0005) | Server Actions remain the UI's entire write/read path; a versioned REST `/api/v1` serves programmatic access. Read-only first (Phase 3), write surface only after tokens + scopes + idempotency + rate limiting exist (Phase 4). |
| **Modular monolith kept** | One deployable, one region, zero queues. No service split — no scaling or team pressure exists (file `00` §2). |
| **Use-case extraction in Phase 3** | The one structural upgrade: `src/lib/<m>/service.ts` use-cases under both adapters, extracted module-by-module **with** the API work (not before — extraction without a second consumer is ceremony). Actions keep their signatures; the UI changes nothing. |
| Supporting decisions | RFC 9457 problem+json errors with `requestId` **required**; hashed bearer tokens with 5 scopes; finance as its own scope; cursor pagination; collection ETags derived from the page result (never an aggregate query); `ApiIdempotencyKey` with `@@unique([tokenHash, key])` + `@@index([expiresAt])` (Phase 4 migration); URL-major versioning with additive-only minors. |

## 2. What was explicitly rejected (with reasons, recorded — not deferred)

| Rejected | Reason of record | Where |
| --- | --- | --- |
| **Microservices / service split** | No pressure only separate deployables relieve: single-digit users, one region, one team-of-one; serverless already scales the monolith. | `00` §2 |
| **GraphQL** | Over-specification for ~15 resources and 1–2 consumers; its caching model is hostile to Next's tag cache; highest complexity of all options. | `02` Option E |
| **tRPC** | Consumers must be TypeScript — excludes curl/scripts/marketplace tooling; solves an internal-drift problem this repo doesn't have. | `02` Option D |
| **OpenTelemetry tracing** | Request IDs + structured logs cover family-scale correlation; SDK weight and config buy data nobody will read at this scale. | `00` §7, `06` §3 |

Also parked (Phase 6, with triggers, not scheduled): RBAC/multi-tenancy (would be a different product), Upstash edge rate limiting, webhooks, async exports, email flows.

## 3. The three ASSUMPTIONs requiring Owner verification

These gate Phase 2–3 work and are recorded in `00` §12; verification results must be written back there.

| # | ASSUMPTION | Verify by | Fallback if false |
| --- | --- | --- | --- |
| 1 | **Vercel Hobby allows 1 daily cron job** (for `/api/cron/maintenance`) | Vercel dashboard → project → CronJobs tab, before Phase 2's cron task | GitHub Actions scheduled workflow POSTs the cron endpoint with `CRON_SECRET` — equally correct, zero Vercel dependency |
| 2 | **Neon free-plan PITR retention ≈ 1 day** | Neon console → history/restore settings, before declaring RPO in Phase 2 | Accept RPO 24 h (daily backup), or the Owner buys history retention (cost decision, not engineering) |
| 3 | **Cloudinary originals in `antiques/certificates` are unsigned-public** (audit lead ③, still open) | Cloudinary console → settings/folder permissions, ideally before Phase 2 closes | If already restricted: Phase 5's signed-delivery task shrinks to verification; if public as assumed: proceed with the planned restricted-folder design |

## 4. Acknowledged: the Vercel 4.5 MB ingress-cap asymmetry

Recorded across the pack (`03` §4/§7, `04` uploadPhoto, `05` threat row 6, `07` §1, `09` §4) and accepted as a deliberate design consequence:

- **UI path:** Server Actions carry up to **12 MB** (`next.config.ts` `serverActions.bodySizeLimit`) — phone photos upload through the cockpit unchanged.
- **API path (Phase 4):** serverless request bodies are capped at **4.5 MB by the Vercel platform — no config raises this.** `POST /v1/items/{id}/photos` therefore enforces **4.5 MB** with `413 PAYLOAD_TOO_LARGE` *before* touching Cloudinary, and API consumers get the client-side downscale guidance (an established repo pattern).
- **Export/upload handlers declare `maxDuration = 60` + `runtime = "nodejs"`** explicitly (default ~10 s; Hobby ceiling 60 s) — the export deadline and Cloudinary timeouts already assume it.

## 5. Criteria that must be met before Step 3 (Phase 1 execution) begins

Exact, checkable, in order:

1. ☐ **The pack + ADR-0005 are committed and pushed** — decisions live in git before code moves; ADR-0005 sits in `docs/adr/` (repo rule: one ADR home).
2. ☐ **Green baseline on the Owner PC:** `npx vitest run` → 211/211 (Docker Desktop up), `npx tsc --noEmit` clean, `npm run lint` (only the 5 pre-existing notes), `npm run build` OK; `git status` clean; local == origin.
3. ☐ **CI lands first** — PR 1 of `14_PHASE1_EXECUTION_PLAN.md` merged and green on main, so every hardening batch is read by CI from the moment it exists. No Phase 1 batch deploys before PR 1.
4. ☐ **Neon pooled URL available** for Batch A's migration (`db:deploy` before that deploy — Owner pastes per the established pattern; used for the run only, never stored).
5. ☐ **ASSUMPTION statuses recorded** in `00` §12 — verified-now or verified-by-Phase-2 with owner and date; nothing silently rides on an unverified assumption.
6. ☐ **No open tickets** anywhere in `.scratch/` that touch the same files (state at closure: zero open tickets).
7. ☐ **CHANGELOG open for the execution day** (same-day entries rule) and `Security-Hardening.md`'s end-to-end checklist at hand.

## 6. What Step 3 is

Phase 1 exactly as planned in [`14_PHASE1_EXECUTION_PLAN.md`](14_PHASE1_EXECUTION_PLAN.md): five sequential PRs — CI pipeline, Batch A (the only DB migration), Batch C, Batch E, then Batches B+D+F (with **Batch D flagged: the one behavior change** — cataloged items become completeness-locked). Every unit is tests-first, one commit per batch, deploy + smoke each, and the six batches close with the live checks written in `Security-Hardening.md`.
