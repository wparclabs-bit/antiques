# 01 — Architecture Maturity Assessment

**Date:** 2026-11-06 · **Baseline:** commit `fa02473` · **Scale:** 0 (absent) – 5 (exemplary), scored against *what the product claims to be*: a family-scale seller's cockpit + showcase, not a platform.

## 2. Scorecard

| Area | Score | One-line verdict |
| --- | --- | --- |
| Architecture | **3.5** | Clean modular monolith; seams uniform; orchestration lives at the seam instead of under it |
| API design | **2.5** | 50 actions with a genuinely uniform contract; no versioned, machine-consumable surface |
| Database design | **3.5** | Right money types, right indexes, append-only history tables; hygiene gaps (no audit trail, no session purge) |
| Security | **3.0** | Strong fundamentals (privacy wall, hashed sessions, origin-bound actions, gate triple-seam); dated hash params, no lockout, no headers — all already planned |
| Reliability | **2.5** | Excellent backup tooling; restore never rehearsed; no timeouts/retry discipline on Cloudinary; orphan risk |
| Observability | **1.5** | Platform logs only — no structured logging, no request IDs, no audit table, no error tracking, no health check |
| Testing | **4.0** | 211 tests, TDD norm, real-DB integration suites; no E2E, no contract tests (no contract yet), no authz sweep |
| Deployment | **3.5** | Trivial, verified path (push + `vercel --prod`); no CI pipeline, manual-only, rollback undocumented |
| Operations | **3.0** | RUNBOOK + backup + smoke checks are real; no monitoring/alerting, no cron hygiene |
| Documentation | **4.5** | ARCHITECTURE / SYSTEM_DESIGN / 4 ADRs / RUNBOOK / GLOSSARY / tutoring pack — rare quality at any scale |

## 3. Area detail

### 3.1 Architecture — 3.5
- **Current:** modular monolith; 13 modules under `src/lib`, each one `"use server"` seam; pure policy modules (lifecycle, floors, estimates, validation, categories); central invalidation (`revalidate.ts`); privacy wall (`public-items.ts`); backup as an out-of-band CLI. Enforced rules documented in `ARCHITECTURE.md` and true in code.
- **Gaps:** orchestration (auth → validate → Prisma → Cloudinary → revalidate) lives inline in `actions.ts`, so a second adapter would duplicate rules; `attributes Json` is schemaless-by-template (acceptable, but ungoverned — file `08` §9); cross-module imports are convention, not enforced.
- **Risks:** rule drift when the REST adapter lands without a shared layer (the export-gate three-seam saga is the proof this risk is real, not hypothetical).
- **Target:** add `service.ts` use-case layer under both adapters (file `00` §4); everything else unchanged.
- **Priority:** P1 (with Phase 3, not before — extraction without a second consumer is ceremony).

### 3.2 API design — 2.5
- **Current:** the API *is* 50 Server Actions (RPC-style, framework-encrypted IDs, `{error, fieldErrors}` responses) + 3 binary route handlers. Contract is uniform and documented (`docs/tutoring/01_API_CONTRACTS.md`), but: no versioning, no machine-readable error codes (messages only), no pagination anywhere, no external callable surface, action IDs invalidated by every deploy (harmless for forms).
- **Risks:** any future consumer (mobile, scripts, marketplace tooling, the family's own verification scripts) has nothing stable to target; "API" today means "compile the repo".
- **Target:** `/api/v1` REST surface per files `02`/`03` — read-only first, tokens with scopes, cursor pagination, problem+json errors, additive-only versioning.
- **Priority:** P2 (product value moderate, learning/option value high).

### 3.3 Database design — 3.5
- **Current:** Postgres 18.6 (Neon) via Prisma 7 (driver adapter). 15 models. Money modeled correctly twice: `Decimal(12,2)` + per-row currency for market-facing amounts, whole-IDR `Int` for family finance. Append-only histories (`Valuation`, `LifecycleEvent`); `Sale.itemId @unique` makes "sells once" a DB guarantee; `@@unique([forwarder, zone])`; slug uniqueness deliberate and persisted. Indexes present on every FK in practice (`state`, `category`, `itemId`, `[itemId,status]`).
- **Gaps:** no audit trail beyond the item lifecycle; expired `Session` rows accumulate forever; no retention policy on anything; cross-aggregate invariants (export gate) live in app code only — fine at this scale, but document as the DB's limit; attributes `Json` has no version stamp.
- **Risks:** a bug or compromise leaves no "who did what" to reconstruct; unbounded table growth is trivial-but-untidy (sessions).
- **Target:** `AuditEvent` table (Phase 2), session/token purge cron (Phase 2), attribute template version stamp (optional, Phase 4+). Schema otherwise stable — no re-modeling needed.
- **Priority:** P1 for audit table, P3 for the rest.

### 3.4 Security — 3.0
- **Current:** scrypt password hashes (node defaults, params not stored); random 32-byte session tokens stored only as SHA-256; httpOnly/lax/secure-in-prod cookies; per-request session validation in pages *and* actions; framework Origin/Host binding on actions; the privacy wall as the real access control; export gate enforced at three seams (post-audit fix `6a63b82`); audit run-1 found 0 confirmed issues (5 leads, 1 closed, 2 fixed, Cloudinary console check open).
- **Gaps:** scrypt N=16384 (OWASP-aligned upgrade `scrypt2` N=2¹⁶ planned, batch A1); unlimited sign-in attempts (lockout planned, A2 — needs the one DB migration); no rate limiting on anything; no security headers/CSP; no MFA; no dependency scanning in CI; Cloudinary originals incl. certificate scans presumed unsigned-public (verify = lead ③); Neon URL pasted per-session for backup runs (used-for-run-only norm — acceptable but stoppable, file `05` §9).
- **Risks:** credential stuffing against the single login page; certificate scan (sensitive document) on public CDN.
- **Target:** file `05` plan — executes the already-approved batches A–F (2026-11-07) as Phase 1, then API-token/MFA/header layers.
- **Priority:** **P0** (Phase 1).

### 3.5 Reliability — 2.5
- **Current:** honest backup story (dockerized `pg_dump` ≥ server version, piece-named files, sequenced same-day folders, git-invisible); serverless is inherently redundant; Vercel retains deployments; empty-ZIP 404 shipped.
- **Gaps:** restore **never rehearsed** (the backup exists; the RTO is a guess); no PITR verification on Neon; no timeout/retry policy for Cloudinary calls; no orphan-photo reconciliation; no health endpoint; no rollback procedure written down (Vercel has one — one click — but it's not in RUNBOOK); export/backup jobs have no failure tracking.
- **Risks:** an untested backup is a hope; a Cloudinary outage currently fails a save action with an uncounted, untyped error.
- **Target:** file `07` — timeouts/retries table, reconcile job, quarterly restore drill, RPO/RTO declared.
- **Priority:** P1 (drill + rollback runbook), P2 (rest).

### 3.6 Observability — 1.5
- **Current:** Vercel runtime logs (plain `console`), Neon/Vercel dashboards. No structured logs, no request IDs surfaced, no audit events, no error tracker, no metrics, no alerting, no health check. Security audit noted it; nothing shipped yet.
- **Risks:** incidents are reconstructed from memory; silent failure classes exist today (upload errors, backup staleness, cron absence).
- **Target:** file `06` — the minimal set that pays: logger, request IDs, health, audit table, Sentry (free tier) for errors, 6 alert rules.
- **Priority:** **P1** (Phase 2 — biggest score jump per unit of work).

### 3.7 Testing — 4.0
- **Current:** 211 vitest tests, TDD as repo norm, real Postgres test DB (truncate-between-tests, `fileParallelism: false`), actions tested through their public contract, pure-policy suites for math, DB round-trip patterns for auth. Lint clean apart from 5 pre-existing stylistic notes.
- **Gaps:** no E2E (browser-level flows untested: login → upload → showcase visibility); no contract tests (nothing to contract-test yet); no explicit authz sweep (guards tested per-action, not swept); no perf/load tests; no mutation testing (fine — policy layer is small).
- **Target:** file `09` — E2E smoke (Phase 3+), contract tests + OpenAPI lint in CI (Phase 3), authz sweep, optional k6 on the export path.
- **Priority:** P2.

### 3.8 Deployment — 3.5
- **Current:** `git push` + `npx vercel --prod --yes`; single region `sin1`; migrations applied deliberately; `npx next typegen` before `tsc` after route changes (known gotcha); Vercel deploys the working tree — a gotcha that already bit once (`ledgerHeading` incident) and belongs in RUNBOOK's discipline section.
- **Gaps:** no CI (typecheck/lint/test/build run only on the Owner's PC); no preview-deploy flow; rollback not documented (Vercel supports instant rollback); no release tagging discipline beyond `v1.0.0`.
- **Risks:** a commit that passes on the PC but fails in CI-less production deploys is the current failure mode — mitigated only by the strong local gate norm.
- **Target:** file `10` — GitHub Actions verify pipeline on every push/PR; deploy stays Owner-triggered (human gate is a feature at family scale); tag → release notes from CHANGELOG.
- **Priority:** P1 (CI), P2 (release mechanics).

### 3.9 Operations — 3.0
- **Current:** RUNBOOK (committed), backup command with sequenced folders, smoke-check habit, documented gotchas, clear "who does what" (Owner + agent, family as Owners).
- **Gaps:** no monitoring/alerting; no scheduled hygiene (sessions, tokens, orphans); no incident runbook (detect→assess→rollback→restore→postmortem); no SLO-style targets (RPO/RTO undeclared).
- **Target:** files `06`+`07`+`11` — alerts, cron, incident runbook, RPO 24 h → 6 h, RTO 4 h.
- **Priority:** P1–P2.

### 3.10 Documentation — 4.5
- **Current:** the strongest area. Architecture trio (README-REPO / ARCHITECTURE / SYSTEM_DESIGN), 4 ADRs, GLOSSARY, RUNBOOK, CHANGELOG with same-day rule, tutoring pack (local), verified per-commit contract docs. Docs updated *in the same commit* as code, per repo norm.
- **Gaps:** this architecture pack (the missing piece — target-state + forward plans); ADR-0005 (API) pending; some drift risk between MASTER.md design tokens and `globals.css` (already flagged in-project).
- **Target:** keep the norm; add this pack; promote `02_ADR` to `docs/adr/0005` on acceptance.
- **Priority:** P0 (this pack is it).

## 4. Top risks (cross-area)

1. **Untested restore** — the single most consequential gap; everything else is recoverable except data you can't bring back. (P1, Phase 2/5.)
2. **Blind spots** — no structured logs/audit/health means the next incident is investigated by guessing. (P1, Phase 2.)
3. **Certificate scans presumed public-CDN** — sensitive document delivery via unsigned URLs. (P1 verify + Phase 5 lockdown.)
4. **Sign-in brute force** — classic, cheap, fully planned (batch A). (P0.)
5. **No CI** — production quality currently rides on local discipline. (P1.)

## 5. What the scorecard must *not* trigger

- No microservices, queues, or Kubernetes "because scores below 4 feel bad" — see file `00` §2/§9.
- No rewrite of the action layer — 211 tests say it works; we *delegate*, not rewrite.
- No GraphQL/tRPC/spec-first rewrite of the internal RPC — Server Actions are correct for the UI (file `02`).
- No RBAC system for one role — the wall + one guard is the right design (ADR-0003).
