# 11 — Migration Roadmap

**Date:** 2026-11-07 · Status legend per phase: goal → tasks → acceptance → risks → complexity (S/M/L) → changes behavior? → DB migration? → infra changes?
**Cadence note:** the repo's norms are tests-first, one commit per unit, CHANGELOG same-day, deploy + smoke after each. Phases are sized for exactly that rhythm; each task is a ticket-sized unit (`.scratch/<feature>/issues/`).
**Execution note (2026-11-28):** Phases 1–4 EXECUTED and closed (CI + hardening batches A–F; the observability core; the Phase 3 read API; the Phase 4 write API — Owner-accepted 2026-11-17). Later phases in this roadmap are unscheduled candidates, not commitments.

## Phase 0 — Documentation and decisions

- **Goal:** the pack is read, corrected, and accepted; the ADR lands; UNKNOWNs get answers.
- **Tasks:**
  1. Owner reads this pack; corrections recorded (no-overwrite norm honored — this is all NEW files).
  2. Accept ADR (file `02`) → promote to `docs/adr/0005-rest-api-v1.md`.
  3. Resolve the three ASSUMPTIONs: Vercel Hobby cron allowance, Neon PITR retention, Cloudinary console check (audit lead ③ — also the §11 verify of file `05`).
  4. Decide the two UNKNOWNs that gate nothing but shape Phase 2/6: email appetite (no for now = fine), offsite drive choice.
- **Acceptance:** ADR-0005 committed in `docs/adr/`; three ASSUMPTIONs resolved in file `00` §12; pack committed to git (it contains no CONFIDENTIAL data — checked at writing time).
- **Risks:** none beyond delay.
- **Complexity:** S · **Behavior change:** none · **Migration:** none · **Infra:** none.

## Phase 1 — Critical hardening (already planned = `Security-Hardening.md` batches A–F, execution 2026-11-07)

- **Goal:** the P0 security gaps from run-1 closed, tests-first, one deploy per batch.
- **Tasks:** batches A–F exactly as specified in `Security-Hardening.md` (A1 scrypt2 + transparent upgrade; A2 lockout migration; B–F: rate/limits, headers, hygiene per that file's plan). Plus from this pack: `npm audit` + Dependabot + gitleaks (file `05` §13) and the CI verify pipeline itself (file `10` §2 — it should exist *before* the batches deploy, so every batch gets a CI read).
- **Acceptance:** all six batches deployed and smoke-green; 211+ tests green (batch A adds suites); CI green on main; audit-report lead ①–④ closed items verified in code.
- **Risks:** batch A is the only DB-migrating batch (lockout fields) — expand-only, rollback-safe; scrypt2 `maxmem` needs verification on Vercel's memory tier (the plan already accounts for it).
- **Complexity:** M (spread over 6 small batches) · **Behavior change:** sign-in only (lockout message) · **Migration:** yes (one, expand-only) · **Infra:** GitHub Actions (new, free).

## Phase 2 — Observability and operations

- **Goal:** the blind spots close — logs, IDs, health, audit table, alerts, cron, backup verification, rollback runbook. Biggest score jump per unit of work (`01` §3.6).
- **Tasks:**
  1. `logger.ts` + request-ID helper (file `06` §1–2) wired into use-cases/adapters as they're touched.
  2. `GET /api/health` + uptime pinger.
  3. `AuditEvent` migration + in-transaction writes in use-cases (Settings→Activity view = stretch).
  4. Sentry (errors only) or the documented skip decision.
  5. Maintenance cron: session purge, backup staleness, Cloudinary orphan dry-run report (file `07` §5, §7).
  6. Backup `manifest.json` + encrypted offsite copy step (file `08` §6).
  7. **Restore drill #1** + RUNBOOK additions (rollback procedure, incident loop).
  8. CI: migration-diff check; previews if Neon branching verifies.
- **Acceptance:** an incident can be traced by `requestId` in < 2 minutes; `/api/health` shows `lastBackupAt`; drill #1 recorded in RUNBOOK with duration + surprises; cron running daily without error for a week.
- **Risks:** scope creep (Activity UI, email alerts) — each is stretch-labeled; Neon branch verification may redirect preview plans.
- **Complexity:** M · **Behavior change:** none user-visible (except lockout visibility if run after Phase 1) · **Migration:** yes (`AuditEvent`) · **Infra:** cron job (or GH Actions schedule), uptime pinger, Sentry account (optional), offsite drive.

## Phase 3 — API v1 read-only surface

- **Goal:** a versioned, token-authenticated, contract-tested read API — value ships before any risky surface exists.
- **Tasks:**
  1. `ApiToken` migration + Settings UI (mint once / list / revoke / `lastUsedAt`) + `api-auth.ts` (hash lookup, scope check) — file `05` §5.
  2. Use-case extraction round 1: modules the read surface touches (`catalog` reads, `showcase/public-items`, `valuation`, `listings`, `sales`, `social`, `shipping`) → `service.ts`; actions delegate; tests keep passing.
  3. Route handlers per `03` §4 (every GET) with cursor pagination, allowlisted filter/sort, ETag/304, problem+json + request IDs, finance stripping + `_omitted`.
  4. Contract tests + OpenAPI CI gate (file `09` §4); authz sweep extended to routes (file `09` §6).
  5. Docs: README section "Using the API", tutoring pack update.
- **Acceptance:** every endpoint in `03` §4 marked ✻ responds per the OpenAPI file; a family script can `curl` the sold ledger with a `finance:read` token and gets 304s on unchanged data; UI behavior byte-identical (no form touched); CI red on any spec/code drift.
- **Risks:** extraction regressions — mitigated by keeping action signatures identical and suites green; token UX confusion — mitigated by once-only display + clear naming.
- **Complexity:** M–L (the extraction is the work) · **Behavior change:** none to UI · **Migration:** yes (`ApiToken`) · **Infra:** none.

## Phase 4 — API v1 write surface

- **Goal:** safe programmatic writes — scopes enforced, idempotent, rate-limited, audited.
- **Tasks:**
  1. Use-case extraction round 2 (write modules): catalog writes, lifecycle, photos, listings, sales, settings.
  2. POST/PATCH/PUT/DELETE routes per `03` §4 (✻✻ set) with strict body validation reusing existing validators.
  3. `ApiIdempotencyKey` migration + replay logic (file `03` §8) — the migration ships both required indexes from day one: `@@unique([tokenHash, key])` (replay lookup + concurrency guard) and `@@index([expiresAt])` (cron purge); per-token rate-limit counters (file `03` §9); token-write audit events (file `03` §11).
  4. Export route (sync, capped) with `export:run` scope + the deadline/partial-manifest hardening (file `07` §6).
  5. Scope-matrix + idempotency test suites (file `09` §6).
- **Acceptance:** the full `04_OPENAPI.yaml` surface green against tests; double-POST with same `Idempotency-Key` replays without a second row; rate-limit headers present; a write without scope returns the documented 403; gate refusals return `GATE_EXPORT_BLOCKED` with the family's message strings.
- **Risks:** this is the phase that can break the export gate if any route bypasses use-cases — the sweep + "routes never import `@/lib/db`" lint rule are the guards; rate-limit counters add one write per request (negligible at family traffic, noted).
- **Complexity:** L · **Behavior change:** none to UI · **Migration:** yes (`ApiIdempotencyKey` + counter columns) · **Infra:** none.

## Phase 5 — Advanced security and reliability

- **Goal:** the "strong locks stronger" layer + rehearsed resilience.
- **Tasks:**
  1. TOTP MFA (optional per account, file `05` §2) + "sign out everywhere".
  2. Security headers + CSP incrementally (file `05` §14); `__Host-` cookie evaluation.
  3. Cloudinary: certificates folder → restricted signed delivery; upload-preset tightening; **console check closure** (if not resolved in Phase 0).
  4. Orphan reconciliation `--apply` (Settings → Maintenance, human-confirmed).
  5. Restore drill #2 (exercises the encrypted offsite path); RPO re-declared from verified Neon PITR facts.
  6. Neon role split (app/migrate/backup-read) if the API is in active use (file `05` §10).
  7. Optional: workflow_dispatch deploy button; k6 worst-case rehearsal; breaker-lite only if bulk imports ever appear.
- **Acceptance:** certificate scan URL 403s without a signature; TOTP enrollment + login flow tested by a real family login; drill #2 recorded; headers present in a `curl -I`.
- **Risks:** CSP vs inline styles (react-bits) — incremental allowlist with visual verification; MFA lockout of a family member — optional enrollment + family recovery path.
- **Complexity:** M · **Behavior change:** login (optional MFA), certificate delivery · **Migration:** yes (TOTP fields) · **Infra:** Cloudinary settings changes.

## Phase 6 — Optional SaaS-grade capabilities (NOT scheduled)

- **Goal:** none scheduled — this is the parking lot with prices attached (file `00` §11). Enter only on a concrete trigger.
- **Items + their triggers:** async exports (`202`/poll) — kits outgrow sync; Upstash edge rate limiting — API traffic beyond token counters' honesty; webhooks (listing.status.changed) — marketplace auto-publishing becomes real (ADR-0001 conversation); OpenTelemetry — debugging that request IDs can't crack; mutation testing CI — policy layer grows 5×; email flows — the family wants them; multi-tenancy/RBAC — **never for this product** (would be a different product).
- **Acceptance:** n/a — each item gets its own ADR + grill if ever triggered.
- **Complexity:** — · **Behavior change:** — · **Migration:** — · **Infra:** —.

---

## Executive summary (one page)

**What the system is today.** A working, documented, tested family product: a private antiques cockpit (catalog, lifecycle, valuations, listings, sales, shipping, exports) and a public showcase, in one Next.js 16 modular monolith on Vercel + Neon + Cloudinary. 50 Server Actions behind a uniform contract, 211 tests, TDD habits, 4 ADRs, a real backup tool, and a security audit already acted on. Its weaknesses are specific and known: no observability, no CI, an unrehearsed restore, dated password-hash params (fix planned), and no stable external surface.

**What it should become.** The same monolith, deliberately strengthened — never rebuilt: (1) hardened doors (Phase 1, already planned); (2) eyes (structured logs, request IDs, audit trail, health, alerts — Phase 2); (3) a shared use-case layer under both of its adapters (Server Actions for the UI, a versioned read-only REST `/api/v1` for scripts and the future — Phase 3), gaining a write surface with tokens, scopes, idempotency and rate limits (Phase 4); (4) stronger locks and rehearsed recovery (MFA option, CSP, signed sensitive delivery, restore drills, RPO/RTO declared — Phase 5). Microservices, GraphQL, queues and tracing are **rejected with reasons**, not deferred.

**What should NOT be over-engineered.** No service split (no pressure exists), no tRPC/GraphQL (wrong fit, file `02`), no message bus (no async domain), no OpenTelemetry (logs + request IDs suffice), no RBAC (one role is the design, ADR-0003), no metrics stack (Vercel/Neon dashboards + health endpoint), no background-job framework (one daily cron), no API-auth for the UI's own transport (Server Actions are the right tool for the browser).

**The first five implementation steps.**
1. Accept this pack + promote ADR-0005 (Phase 0, an afternoon).
2. Stand up GitHub Actions verify pipeline (typegen→tsc→lint→test→build) so every later batch lands with a CI read (Phase 1 pre-work).
3. Execute `Security-Hardening.md` batches A–F as planned (Phase 1; batch A = the scrypt2 + lockout migration).
4. Ship observability: logger + request IDs + `/api/health` + `AuditEvent` + backup manifest, then **restore drill #1** (Phase 2).
5. Phase 3 first ticket: `ApiToken` migration + Settings token UI, then read-only `/v1/items` — value in a day, risk near zero.

*(This summary is duplicated as `12_EXECUTIVE_SUMMARY.md` for standalone reading.)*
