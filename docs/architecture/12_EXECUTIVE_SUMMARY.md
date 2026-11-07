# 12 — Executive Summary

**Date:** 2026-11-07 · **Status:** Proposed, awaiting Owner acceptance · Full pack: files `00`–`11`.

## What the system is today

A working, well-documented family product: a private antiques **cockpit** (catalog, lifecycle, valuations, listings, sales, shipping rates, exports) and a public **showcase**, in one Next.js 16 **modular monolith** on Vercel (sin1) + Neon Postgres + Cloudinary. 50 Server Actions behind one uniform contract, 211 tests with TDD habits, 4 ADRs, a real backup tool with a verified production run, and one security audit already acted on (fixes shipped `6a63b82`). Known weak spots: no observability, no CI, an unrehearsed backup restore, dated password-hash parameters (fix already planned in `Security-Hardening.md`), and no stable surface for anything outside a browser.

## What it should become

The same monolith, deliberately strengthened — never rewritten:

1. **Hardened doors** — the approved batches A–F (scrypt2 upgrade-on-login, sign-in lockout, headers, hygiene), plus CI.
2. **Eyes** — structured JSON logs, request IDs, `/api/health`, an append-only audit trail, Sentry errors-only, daily maintenance cron, backup manifests + encrypted offsite copy, and the first **restore drill**.
3. **A shared use-case layer** under both transports — Server Actions keep serving the UI; a versioned **REST `/api/v1`** (read-only first) serves scripts, verification tooling, and learning, with hashed tokens, scopes, cursor pagination, ETags and problem+json errors.
4. **A write API** only after tokens + idempotency keys + rate limits exist, reusing the same use-cases so the lifecycle machine and the SKBCB export gate are inherited, never re-implemented.
5. **Stronger locks, rehearsed recovery** — optional TOTP, CSP, signed delivery for certificate scans, quarterly restore drills, declared RPO 24 h / RTO 4 h.

## What should NOT be over-engineered (rejected with reasons)

- **Microservices / queues** — no scaling or team pressure exists; serverless scales the monolith.
- **GraphQL / tRPC** — wrong fit for ~15 resources and a browser-first UI (ADR file `02`).
- **OpenTelemetry tracing** — request IDs + structured logs cover family-scale correlation.
- **RBAC / multi-tenancy** — one role is the design (ADR-0003), not a limitation.
- **Metrics stack, job framework, circuit breakers** — dashboards + one cron + graceful degradation are the honest amount.

## The first five implementation steps

1. Accept this pack; promote ADR-0005 to `docs/adr/`; resolve the three ASSUMPTIONs (Vercel cron, Neon PITR retention, Cloudinary console check).
2. Stand up the GitHub Actions verify pipeline (typegen → tsc → lint → test → build) — every later change lands with a CI read.
3. Execute `Security-Hardening.md` batches A–F as planned (one DB migration, expand-only).
4. Ship observability: logger + request IDs + health + audit table + backup manifest; run **restore drill #1**.
5. Start Phase 3: `ApiToken` migration + Settings token UI, then read-only `/v1/items` — real value in a day, near-zero risk.
