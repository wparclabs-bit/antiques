# 10 — CI/CD Plan

**Date:** 2026-11-07 · Baseline: no CI — the full gate (typecheck → lint → vitest → build) runs only on the Owner's PC, and deploys are `git push` + `npx vercel --prod --yes`. The pipeline below automates the gate, **keeps the human deploy trigger**, and adds the checks this pack's other plans depend on.

## 1. Principles

1. **CI automates verification; the Owner triggers deploys.** At family scale the human gate is a feature (the Owner reviews what goes live). Tag-triggered auto-deploy is a Phase 5 *option*, not the default.
2. **The pipeline is the repo's law, not a suggestion** — the local gate norm remains, but CI is what catches the day the norm slips.
3. **One workflow, fast feedback:** the verify job targets < 10 minutes (tests are the long pole: sequential DB suites).

## 2. Pipeline (GitHub Actions, private repo — free tier)

```
push / PR ──▶ verify ──────────────────────────────────────▶ required for merge
              ├─ typecheck:  npx next typegen && tsc --noEmit   (typegen first — route gotcha)
              ├─ lint:       npm run lint                       (5 pre-existing notes = baseline; CI fails on new ones)
              ├─ test:       vitest run (Postgres service container, TEST_DATABASE_URL)
              ├─ build:      next build (turbopack, cacheComponents on)
              └─ api:        @redocly/cli lint 04_OPENAPI.yaml   (Phase 3+; until then the file lints standalone)
             security ──▶ gitleaks (secret scan) + npm audit --omit=dev (high/critical fails)
             migrations ─▶ prisma migrate diff (shadow DB vs migrations dir) — Phase 2+
             preview ────▶ Vercel preview deploy on PRs (Phase 2; personal private repo — Hobby restriction applies to ORG repos only)
tag v* ─────▶ release ───▶ draft release notes from CHANGELOG (same-day entries rule)
```

Service container for tests (replaces "Docker Desktop up" on the Owner's PC for CI runs):

```yaml
services:
  postgres:
    image: postgres:18-alpine   # ≥ server version — the pg_dump gotcha, mirrored
    env: { POSTGRES_PASSWORD: test, POSTGRES_DB: antiques_test }
    options: >-
      --health-cmd "pg_isready -U postgres" --health-interval 5s
      --health-timeout 5s --health-retries 10
```

Gotchas baked into the workflow (from the repo's own history): `npx next typegen` **before** `tsc` after route changes; `prisma generate` via `postinstall`; test suites need `fileParallelism: false` (already in `vitest.config.ts`); `DATABASE_URL` env must point at the service DB; CRLF — checkout with `core.autocrlf false` so migration checksums can't drift in CI.

## 3. OpenAPI validation (Phase 3, with the API)

- `@redocly/cli lint` on `04_OPENAPI.yaml`: spec validity, no dangling `$ref`s, operationId uniqueness.
- Contract tests (`09` §4) validate real handler responses against the spec — CI therefore fails if the spec and the code disagree. The spec is load-bearing from its first path.

## 4. Security scanning

- **gitleaks** on every push (full history scan on the first run — the repo has been careful, but verify once).
- **`npm audit --omit=dev`** fails on high/critical runtime-dep findings; dev-dep findings reported, not gating.
- **Dependabot** alerts + weekly version PRs (config file in `.github/`).
- Phase 5 optional: scheduled `semgrep` (manual runs already exist; only schedule it if findings are actionable).

## 5. Preview deployments

Vercel CLI comment-bot or Git integration on PRs: a preview URL per branch, backed by a **Neon branch** database (verify plan limits — ASSUMPTION; fallback = preview against local-only testing, previews skipped). Preview env vars use a Neon branch URL + test Cloudinary folder. This is where E2E (file `09` §5) can run per-PR once it exists.

## 6. Migration checks

- Phase 2+: `prisma migrate diff --from-migrations ./prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url …` in CI — catches drift between migrations and schema (the class of bug behind the CRLF incident) before merge.
- Deploy-time rule (RUNBOOK, already the habit): migrations are applied **deliberately** with `db:deploy` — never implicitly by a deploy. CI enforces the *pairing* check: a PR containing `prisma/migrations/**` changes must tick the "migration applied to prod" box in its description (process check; the roadmap's Phase 4 adds the expand/contract review as a code-review rule).

## 7. Production deploy

Current, unchanged in this plan:

```
git push (main)  →  Owner runs:  npx vercel --prod --yes  →  smoke-check (/, /piece/<slug>, login, one action)
```

Phase 5 option (explicitly optional): a `workflow_dispatch` "Deploy production" button in Actions that runs the verify gate then `vercel --prod` with `VERCEL_TOKEN` — same human trigger, auditable execution. Recommend adopting only if the Owner finds the terminal step annoying; otherwise the current two-command habit stays.

## 8. Rollback

- **Code:** Vercel instant rollback (deploy list → promote previous). RUNBOOK gets the one-page procedure in Phase 2 (file `07` §9). Safe because migrations expand/contract.
- **Data:** forward-only (file `08` §1); true loss → restore path (file `07` §8).
- **After any rollback:** the next deploy must include the fix or the revert commit — a rolled-back deploy followed by redeploying the same broken main is the classic foot-gun; the postmortem ticket (file `06` §12) is where that gets caught.

## 9. Release notes

- **CHANGELOG.md same-day entries** remain the norm (repo rule, verified in practice) — CI's release job drafts GitHub Release notes from the CHANGELOG's section for the tagged date(s).
- Tags: `v1.0.0` exists; releases continue as `vX.Y.Z` on user-visible milestones (API v1 read-only = `v1.1.0` candidate, write surface = `v1.2.0` — visible in `11_MIGRATION_ROADMAP`).

## 10. UNKNOWN / ASSUMPTION

- ASSUMPTION: GitHub Actions free tier covers this repo's volume (private repo, ~2,000 free minutes/month; this pipeline is minutes-scale per run). Verify after the first month.
- ASSUMPTION: Vercel preview deploys work on this private *personal* repo (the Hobby restriction is on private **org** repos — memory-verified distinction). If previews fail, skip them; nothing else in the plan depends on previews.
