# Security Audit Report — Antiques

**Phase 2: Security & Vulnerability Audit** — executed 2026-11-01. Companion documents: [`CLEAN_CODE_REPORT.md`](CLEAN_CODE_REPORT.md) (Phase 1 quality scan), [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md).

## 1. Verdict

**No Critical or High severity vulnerabilities. Production dependency audit: 0 vulnerabilities. SAST: 0 findings across 4 rulesets. No secrets in tracked files.**

| Surface | Result |
| --- | --- |
| SAST (Semgrep, 4 rulesets, 103 files) | **0 findings** |
| Supply chain (OSV-Scanner v2.7.0) | 3 advisory hits — **all dev-only, Low/Moderate** (§3) |
| `npm audit --production` | **0 vulnerabilities** |
| `npm audit` (incl. dev) | 21 (2 low, 19 moderate) → patch-level dev-tool bumps applied via `npm audit fix`; remaining ones are upstream-blocked (§3) |
| Secrets sweep | Clean (§4) |
| Manual review — SQLi / XSS / access control (§5) | Clean |
| Post-remediation gates | `tsc --noEmit` clean · **167/167 tests green** |

## 2. Tools Run & Setup Notes

| Tool | Version | Invocation | Note |
| --- | --- | --- | --- |
| Semgrep | 1.183.0 (`pip install semgrep`) | `semgrep scan --config p/ci src/` + `p/security-audit` + `p/secrets` + `p/owasp-top-ten` | Windows-native run worked (no Docker fallback needed) |
| OSV-Scanner | **v2.7.0** (official GitHub release binary) | `osv-scanner.exe -r . --format json` | **Prompt correction:** `@google/osv-scanner` does not exist on npm (E404 — verified for both scoped and unscoped names). Installed the official Windows binary from `github.com/google/osv-scanner/releases`, SHA-256 verified against the release's published `SHA256SUMS` (`9964ed…86438` — match). Binary kept in a scratch temp dir, not the repo. |
| npm audit | npm bundled | `npm audit`, `npm audit --production`, `npm audit fix` | — |
| Manual sweeps | — | pattern greps + code review | §4, §5 |

**Coverage caveat (honest):** Semgrep reported *partial parsing* on `src/app/family/items/[id]/page.tsx` (lines 853+, 1,153-line file) — rule coverage on that one file is reduced. This is the same file CLEAN_CODE_REPORT flags as P1-5 (split the dossier page); refactoring it also restores full SAST coverage.

## 3. Supply Chain Findings & Actions

| Advisory | Package (chain) | Severity | Production-reachable? | Action |
| --- | --- | --- | --- | --- |
| GHSA-gcqx-w48m-w2h4 / CVE-2026-93753 — `deepmerge.mergeObject()` prototype poisoning | `deepmerge@4.3.1` via `shadcn@4.22.1 → @shadcn/registry` | CVSS v3.1 `C:N/I:L/A:N` → **Low** (npm: low) | **No** — dev CLI only, used for component scaffolding on the developer machine | Accepted risk: **no fixed release exists**; not installed in production runtime |
| GHSA-g3hv-75wg-m249 / CVE-2026-118764 — minimatch glob-parts DoS amplification | `minimatch@3.1.5` (via `eslint`, `@eslint/*`, `eslint-config-next` plugins) and `minimatch@10.2.6` (via `typescript-eslint`, `ts-morph`/shadcn) | CVSS v4 `VA:L` only → **Low/Moderate** (npm: moderate) | **No** — linting/tooling only | Accepted risk: fix is minimatch **11.0.1**, but no parent package has released a compatible range yet (`npm audit fix` made no change); forcing it would break dev tooling for a dev-only DoS with no production exposure |

**Actions taken (non-breaking, verified):** `npm audit fix` applied patch-level dev-tool bumps — `@babel/{generator,parser,traverse,…}` → 7.29.12, `@typescript-eslint/*` 8.72.0 → 8.72.1, `@shadcn/registry` 0.2.0 → 0.2.1 (introduces two new dev-only transitive deps `@modelcontextprotocol/core@2.4.0`, `@modelcontextprotocol/server@2.4.0` — noted as new supply-chain surface, dev-only). No runtime dependency changed. Rollback snapshot held at `%TEMP%\package*.audit-backup`.

**Re-audit trigger:** when `eslint-config-next`, `typescript-eslint`, or `shadcn` release versions accepting `minimatch@>=11.0.1`, re-run `npm audit fix` and clear the moderate findings.

## 4. Secrets & Hardcoded Credentials Sweep

| Check | Result |
| --- | --- |
| Credential patterns in **tracked** files (`AKIA…`, `sk_live`, `ghp_…`, `AIza…`, `xox…`, PEM/OPENSSH keys) | **None** |
| Hardcoded password/secret/token/api-key literals in `src/` (outside `process.env`) | **None** |
| `.env*` tracking | `.gitignore` lines 33–35 + 47: `.env*` ignored, `!.env.example` exception — real secrets (Neon URL, Cloudinary keys, owner password) are **untracked**; only placeholders ship in `.env.example` |
| `DUMMY_PASSWORD_HASH` (`src/lib/auth/actions.ts:20`) | **Accepted by design** (per audit brief): a fake-format scrypt hash compared on the unknown-email sign-in path to equalize timing. Authenticates nothing; documented in-code. Not a credential. |
| Seed defaults in `.env.example` / `prisma/seed.ts` | Placeholder dev credentials (`owner@antiques.local` / `antiques-owner-1`) with explicit "never commit the real production values" guidance — acceptable |

## 5. Manual Security Review (focus areas)

**SQL injection / Prisma safety — clean.**
- Zero `$queryRaw` / `$queryRawUnsafe` / `$executeRaw` in production code — every query goes through the Prisma query builder with its parameterization.
- `$executeRawUnsafe` appears **only in the test harness** (`*.test.ts`) as static `TRUNCATE … CASCADE` strings; verified no `${…}` interpolation in any of them. They run against the disposable `antiques_test` database only.

**XSS — clean.**
- One `dangerouslySetInnerHTML` site: `(showcase)/layout.tsx:38`, injecting the static, compile-time `themeInitScript` constant (theme pre-paint). No user- or DB-derived data reaches it. No other `innerHTML` sinks exist.
- All item names/stories/settings render through React's default escaping.

**Access control — clean.**
- All 9 `"use server"` modules (`auth`, `catalog`, `lifecycle`, `listings`, `sales`, `shipping`, `showcase`, `social`, `valuation`) call `requireUser()`/`requireOwner()` at the top of every exported action (guard counts 2–12 per module, verified).
- Route handlers (`listing-kit`, `export/download`) guard with `requireUser()` before building ZIPs.
- Sessions: 32-byte random token in an `httpOnly` cookie; DB stores only the SHA-256 hash (a DB leak yields no usable sessions); 30-day expiry with stale-row deletion; unknown-email sign-ins burn a dummy scrypt comparison (timing equalization).
- `src/proxy.ts` performs cookie-*presence* redirects only — the code documents that real validation always happens server-side, which the guard sweep confirms. The public Showcase reads Items exclusively through the projected `select` in `public-items.ts` (private columns never fetched).

## 6. Post-Audit Verification

```
npx tsc --noEmit        → clean
npm test                → 14 files / 167 tests passed
npm audit               → 21 (2 low, 19 moderate) — dev-only, upstream-blocked
npm audit --production  → found 0 vulnerabilities
```

## 7. Recommendations (none blocking)

1. **Re-audit trigger** on upstream minimatch@11-compatible releases (§3).
2. **Split `family/items/[id]/page.tsx`** (already P1-5 in CLEAN_CODE_REPORT) — restores full Semgrep parse coverage on the largest file.
3. **Pin & verify CI:** add `npm audit --production` + OSV-Scanner to CI (OSV has an official GitHub Action) so supply-chain drift fails loudly; the Sin1 Vercel deployment currently has no automated dependency gate.
4. **Consider `overrides` for `minimatch@^11`** only after upstream compatibility — not before; breaking dev tooling over a dev-only DoS is a bad trade.

---

## Addendum — 2026-11-28 (resolution status, not a re-audit)

This report is the 2026-11-06 run-1 record; kept as history, not rewritten.
Resolution of record:

- **Findings ②④ + hardening themes** → fixed `6a63b82` (export-gate third
  seam, the unpinned npx hook emptied from `.claude`, gitignore hardening),
  then the six approved hardening batches A–F shipped (scrypt2 with
  transparent upgrade-on-login, sign-in lockout, security response headers,
  input caps, the completeness lock, backup hygiene) — planned in the local
  `Security-Hardening.md`, executed before Phase 2.
- **Lead ① (seed password)** — closed by the Owner's own login test
  ("No its fine"); the placeholder does not open production.
- **Lead ③ (Cloudinary certificate-scan delivery)** — the ONE remaining
  open item; Owner-side console/incognito check of their own scan URL.
- **Lead ⑤ (research PII)** — repo set PRIVATE by the Owner; the sales
  research page + dataset are family-local by design.
- **Recommendation 3 (CI dependency gate)** — shipped as
  `.github/workflows/security.yml` (gitleaks + dependency audit, scheduled).
