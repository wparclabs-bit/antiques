# 05 — Security Hardening Plan

**Date:** 2026-11-06 · **Baseline:** post-run-1 fixes (`6a63b82`), 211/211 tests.
**Relationship to existing work:** `Security-Hardening.md` (repo root, local) already holds the Owner-approved **batches A–F** with execution day 2026-11-07. This file does **not** re-plan those batches — it records them as Phase 1 (§1) and adds the **API-era layer** (tokens, scopes, MFA, threat model) that the audit predates. On any conflict, `Security-Hardening.md` wins for batches A–F; this file wins for everything it adds.
**Execution note (2026-11-28):** Phase 1 SHIPPED (batches A–F, before Phase 2). The API-era layer shipped where it was needed — tokens/scopes/idempotency/rate limits/audit in Phases 3–4; MFA and anything beyond stays a parked candidate.

## 1. Authentication

| Aspect | Current (verified) | Target |
| --- | --- | --- |
| Password hashing | scrypt, node defaults N=16384, params not in stored string | `scrypt2` format N=2¹⁶ r=8 p=1, `maxmem` raised, transparent upgrade-on-login — **batch A1** |
| Sign-in attempts | unlimited, burns scrypt every try | counter + 15-min lockout after 5 failures; cheap rejection while locked; unknown emails keep dummy-hash burn — **batch A2** |
| Sign-in rate limiting (IP-level) | none | Phase 4: same per-token counter pattern applied pre-hash for `/api/v1`; UI sign-in keeps lockout + Origin binding (no public signup exists) |
| Identity model | one role, every login is an Owner (ADR-0003) | unchanged; API tokens carry scopes, **not** roles (file `02` ADR consequence) |
| Recovery | seed/reset via family PC + DB (RUNBOOK); no email | unchanged for UI; Phase 6 optional email flows — UNKNOWN whether the family wants email at all |

## 2. MFA

- **Recommendation:** TOTP (authenticator-app codes) as an *optional per-account* second factor in Phase 5 — the collection data is the family's crown jewel and the login page is the front door. Enrollment + challenge flow lives in Settings; recovery = another family member's login (real recovery path at family scale) or seed reset.
- **Why not SMS:** cost + SIM-swap + no email/SMS provider exists in the stack.
- **Why optional, not forced:** one-role family logins behind a private URL; forcing MFA on a non-technical family member risks lockouts that are worse than the threat. Revisit if the repo ever goes public again (it went PUBLIC→PRIVATE 2026-11-06).
- **Trade-off stated:** adds a schema field + settings UI + verify step; ~1 day of work; zero product behavior change otherwise.

## 3. Password reset

Current honest state: there is no email provider, no public signup, and `SEED_OWNER_*` is the bootstrap. Target: keep "reset = family PC + documented seed/reset command" (RUNBOOK) as the primary path; document it in `Security-Hardening.md` batch F hygiene if not already; email-based reset is Phase 6 and gated on the UNKNOWN email question. No hidden security magic — the reset path **is** the DB, so the DB credentials' hygiene (§9) is the real control.

## 4. Session management

Current (verified in `session.ts`): 32-byte random tokens, DB stores SHA-256 only, 30-day expiry, httpOnly + sameSite=lax + secure-in-prod cookie, expired rows deleted on access.
Target additions (small, Phase 2 unless noted):

1. **Purge job** — expired session rows currently accumulate; daily maintenance cron deletes `expiresAt < now - 7d` (grace keeps nothing needed; row has no refresh semantics).
2. **Rotation on sign-in** — already implicit (new token per login). Keep.
3. **"Sign out everywhere"** — Settings button deleting all of a user's sessions (cheap, useful after a lost phone). Phase 5.
4. **Cookie flags** — add `__Host-` prefix consideration when the site is HTTPS-only in practice (it is, on Vercel); verify no regression on localhost dev. Phase 5, cosmetic-hardening.

## 5. API tokens & scopes (Phase 3–4, new)

Designed fully in `03_API_V1_DESIGN.md` §2–3; security-relevant rules restated here because this is the plan that governs them:

- Minted only through the logged-in Settings UI; shown **once**; stored SHA-256-hashed with a display prefix.
- Scopes: `catalog:read`, `catalog:write`, `finance:read`, `settings:write`, `export:run`. Finance endpoints hard-403 without `finance:read`; finance **fields** are stripped with `_omitted` markers.
- `catalog:write` inherits the full rule set by construction — it calls the same use-cases as actions (gate, photo limits, state machine). **No endpoint may bypass a use-case.** This is the single most important line in this file.
- Expiry default 1 year; revocation immediate; `lastUsedAt` surfaced in Settings so dead tokens get pruned.
- Token creation/revocation themselves are `AuditEvent`s.
- CSRF: REST uses Bearer headers — **no cookies, no CSRF surface**. Server Actions keep framework Origin/Host binding. The two transports' postures are documented in `03` §11 and must not be mixed (no cookie-auth on `/api/v1`).

## 6. CSRF posture (recorded, not new work)

- Server Actions: Next 16 verifies Origin/Host before executing actions (verified in the pinned framework source, tutoring pack §API). Form targets are same-origin by construction.
- Route handlers: existing 3 return ZIPs to logged-in navigations — no state change, no CSRF risk.
- `/api/v1`: Bearer-only. Keep it that way; never add cookie auth to the API.

## 7. Rate limiting & lockout summary

| Surface | Mechanism | Status |
| --- | --- | --- |
| UI sign-in | account lockout (5 fails → 15 min) | Phase 1 batch A2 |
| UI actions (authenticated) | none — single family, per-request session check | accepted; revisit never unless a family member's device is compromised, in which case revoke sessions (§4) |
| `/api/v1` reads/writes | per-token fixed-window counters in Postgres (120/min read, 30/min write) → 429 | Phase 4 |
| `/api/v1` showcase (public) | CDN cache + Vercel platform limits only | accepted |

## 8. Audit logs

`AuditEvent` table (Phase 2 migration): `id, at, actorType (USER|TOKEN), actorId, action, resourceType, resourceId, before json, after json, requestId, ip`. Written in the same transaction as the mutation, by the **use-case layer** — UI and API writes both land here with zero extra seams. Append-only: no update/delete path in code; DB role for the app has no need to mutate it (§10). Retention 2 years (file `08` §4). What gets audited: item create/edit/delete, transitions, sale record, listing create/activate/end, settings changes, token lifecycle, export runs, invite/leave actions. What doesn't: reads.

## 9. Secrets management

- **Current reality:** secrets live in Vercel env vars (prod) and local `.env`/`.env.local` (gitignored). The Neon pooled URL is pasted into chat per session for backup runs — used for the run only, never stored (established norm).
- **Target hygiene (Phase 1–2):**
  1. Stop the chat-paste pattern where practical: `vercel env pull .env.local` gives the PC the URL without chat transit. (Not urgent — the URL never lands in git, and the chat is private; recorded as the preferred improvement.)
  2. Redaction discipline: already shipped for dump-error URLs (`c974fe6`); extend to the shared logger's redaction list (password hashes, session tokens, API tokens, connection strings) — file `06` §2.
  3. `gitleaks` in CI (file `10`) so history can't acquire a secret silently.
  4. Cloudinary API secret: server-only env var, never imported into client bundles; upload signatures are computed server-side (already true — signed SHA-1 POSTs).
- **Never:** secrets in the repo, in test fixtures (use `TEST_DATABASE_URL` only), or in logs.

## 10. Least-privilege DB access

Current: one Neon pooled connection string does everything (app, tests, migrations, backup). Target (Phase 5, when convenient):

| Role | Use | Grants |
| --- | --- | --- |
| app | Vercel runtime (pooled URL) | DML on public schema; **no** DDL |
| migrate | explicit `db:deploy` runs (direct URL) | DDL |
| backup_read | pg_dump runs | SELECT + pg_dump-compatible reads |

Trade-off stated: Neon free plan manages roles simply; splitting roles adds one more credential to keep. Worth it the day a second consumer (API tokens) exists — which is exactly when this plan's Phase 4/5 lands. Until then, the single-credential risk is bounded by: repo private, env secrets server-side, no SQL injection surface (Prisma parameterizes everything).

## 11. Cloudinary sensitive-asset delivery

- **Suspect (verify = audit lead ③, still open):** originals in `antiques/certificates` (SKBCB scans — sensitive documents) and `antiques/showcase`/`antiques/items` are presumed reachable via **unsigned** delivery URLs.
- **Target (Phase 5):** the certificates folder becomes **restricted** — delivery requires signed URLs minted server-side by a cockpit route handler (pattern identical to the existing photos-zip handlers). Item photos and hero can stay public-by-design (they are the product); if the family prefers, item originals go restricted too and only derived showcase variants stay public — an Owner preference call, not an engineering one.
- Also in Phase 5: narrow the upload preset (folder-constrained, format-whitelisted), rotate the API key pair after any incident, and record the console check as a ticket.

## 12. Export authorization

Already the strongest seam in the app — recorded here so plans don't regress it:

1. Cockpit pages/actions: `requireUser` first statement.
2. International listing activation: SKBCB gate (ADR-0002).
3. `updateItem` refuses gate-relevant edits while an active international listing is uncertified (third seam, `6a63b82`).
4. Exports/ZIPs: `export:run` scope on `/api/v1/exports` (Phase 4); cockpit handlers session-checked.

The API's write endpoints must route through the same use-cases so seam #2/#3 are inherited, not re-implemented.

## 13. Dependency scanning

- Phase 1 (cheap): `npm audit --omit=dev` in CI, failing only on high/critical in runtime deps; review dev-dep findings monthly.
- Phase 1: enable **Dependabot alerts** on the GitHub repo (private repo = free) + weekly version PRs (`npm outdated` habit replaced).
- Phase 5 (optional): `semgrep` already run manually (results JSONs in repo root, untracked); make it a scheduled workflow only if it earns its keep.

## 14. Security headers

Phase 5 (batch in `Security-Hardening.md`): `Strict-Transport-Security` (max-age 1y), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` minimal. **CSP** is the valuable-but-careful one: Next 16 supports nonce-based CSP via `proxy.ts`; the showcase uses inline styles from the react-bits ledger components and `next/font` — start with `style-src 'self' 'unsafe-inline'` + frame-ancestors none, tighten incrementally, and let the visual-gate catches (the taste-trial lesson: measure before/after) prove nothing broke. Cloudinary delivery host must be in `img-src`.

## 15. Threat model (STRIDE-lite)

| # | Threat | Vector | Existing control | Added by plan |
| --- | --- | --- | --- | --- |
| 1 | Credential stuffing on `/family/login` | internet | Origin binding, vague errors, no public signup | lockout (A2), scrypt2 (A1), optional TOTP (Phase 5) |
| 2 | Session theft | XSS / device access | httpOnly cookie, hashed-at-rest tokens | CSP (Phase 5), sign-out-everywhere |
| 3 | Data exfiltration via API token leak | token in a script/repo | scope-limited tokens, hashed storage, revocation | `lastUsedAt` visibility, gitleaks, token audit events |
| 4 | Sensitive document exposure (SKBCB scans) | unsigned CDN URLs | none yet | console check (lead ③), signed restricted delivery (Phase 5) |
| 5 | SQL injection | — | Prisma parameterization everywhere | (none needed; keep it that way — no raw SQL) |
| 6 | Malicious upload | photo/scan upload | signed uploads, server-side validation, 12 MB cap on the action path / 4.5 MB Vercel ingress cap on the API path (enforced `413`, file `03` §7) | format allowlist on preset (Phase 5) |
| 7 | Privilege misuse within family | anyone logged in = full rights | ADR-0003 by design, family trust model | audit events make actions attributable |
| 8 | Supply chain | npm deps | pinned versions, lockfile | `npm audit` + Dependabot in CI |
| 9 | Secrets leak | git history, chat | gitignored env/artifacts, private repo | gitleaks CI, `vercel env pull` habit |
| 10 | Price/negotiation data leak (the family's sharpest edge) | API, git, exports | repo private; research data scrubbed from history (`a781560`); finance behind `finance:read` | API finance stripping with tests; backup encryption (file `08`) |
