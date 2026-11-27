# 02: Security headers + CSP (report-only → enforced)

**Type:** task · **Phase 5 step 2** · **Blocked by:** none
**Status:** ready-for-agent (builds on the Owner's go)

**Why:** `next.config.ts` ships five headers (Batch B) but no CSP — Next's
inline runtime scripts made a nonce design task, deliberately deferred. The
roadmap Phase 5 wants CSP incrementally plus a `__Host-` cookie evaluation.

**Changes**

1. **Report-only pass**: `Content-Security-Policy-Report-Only` with a real
   policy (script-src 'self' 'nonce-X' 'strict-dynamic'; the usual
   frame/img/connect sources: Cloudinary CDN, Vercel, Sentry ingest when
   DSN set). The nonce flows through `src/proxy.ts` (Next 16 nonce
   propagation) into the document. No page breaks by construction.
2. **Read the report**: the Owner browses the site for a day
   (showcase + cockpit + WhatsApp buttons + theme toggle); violations land
   in the browser console — each one is either an allowlist entry with a
   written reason or a code fix.
3. **Enforce**: the header flips from Report-Only to enforcing CSP with the
   same policy. Verify visually per surface (ledger, category ScrollStack,
   cockpit dossier, MFA/none login) — react-bits inline styles must be
   `style-src-attr 'unsafe-inline'` at worst, never script.
4. **`__Host-` cookie evaluation**: rename the session cookie to
   `__Host-antiques_session` (path=/, secure, no domain) — one-line cost,
   everyone signs in once more; decide yes/no with the Owner at build time.

**Tests first**

- headers suite (next.config): CSP presence + nonce format on a rendered
  page (contract-style test over the proxy's header bag).
- session suite: cookie name constant + the `__Host-` attributes if adopted.

**Acceptance**

- [ ] Report-only shipped and quiet after the Owner's browse day
- [ ] Enforced CSP deployed; every surface visually verified
- [ ] `curl -I` shows the full header set
- [ ] Owner acceptance line recorded here
