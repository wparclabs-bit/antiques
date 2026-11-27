# Phase 5 — Advanced security & reliability (spec)

**Created:** 2026-11-28 · **Source:** `docs/architecture/11_MIGRATION_ROADMAP.md` Phase 5
+ `05_SECURITY_HARDENING_PLAN.md` §2/§10/§14 · **Owner ask:** "give me step by
step to do this" · **Status:** planned — scope recommended below, build starts
on the Owner's go per step.

## Scope decisions (recommended defaults, Owner may adjust any)

| # | Decision | Recommendation (default) |
| --- | --- | --- |
| D1 | Which steps | **All four** (01–04 below) |
| D2 | MFA mandate | **Optional per family member** — the pack's risk note wins (a locked-out member must not halt the family trade); recovery = password re-entry |
| D3 | CSP rollout | **Report-only first** (Owner browses for a day; violations read from the console), then enforce with a per-request nonce |

## Execution order (one PR per step, tests-first, full gate + deploy + smoke each)

```
01  Certificates → signed delivery   no migration · closes audit lead #3
02  Security headers + CSP           no migration · report-only → enforce
03  TOTP MFA (optional) +            migration add_totp_signout (expand-only)
    sign-out-everywhere
04  Orphan-photo reconciliation UI   no migration
```

Deferred with reasons (unchanged from the roadmap): restore drill #2
(blocked by the parked offsite backup — see ROADMAP parking lot), Neon role
split (API use still light), k6 rehearsal / deploy button (optional, skip).

## Gates (every step)

`npx vitest run` → `npx tsc --noEmit` → `npm run lint` (1 pre-existing
warning) → local `npx next build` → commit → push → `npx vercel --prod
--yes` → smoke (home 200, `/family/login` 200, category page renders) →
CHANGELOG same-day entry → Owner verifies on Vercel → acceptance line in
the ticket.

## Out of scope for Phase 5

Category schemas (separate grill), marketplace auto-publishing (ADR-0001
talk), offsite backup resumption (parked mid-setup in the ROADMAP), Phase 6
SaaS-grade items.
