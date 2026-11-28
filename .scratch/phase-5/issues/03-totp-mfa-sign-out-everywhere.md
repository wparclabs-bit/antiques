# 03: TOTP MFA (optional per member) + sign-out-everywhere

**Type:** task · **Phase 5 step 3** · **Blocked by:** none
**Status:** ready-for-agent (builds on the Owner's go)

**Why:** roadmap Phase 5 task 1 — the "strong locks stronger" layer.
**Decision D2 (default):** MFA is **optional per family member**; recovery =
any Owner can disable their own MFA with password re-entry. Nobody is
forced; a lost phone cannot halt the family trade.

**Migration** `add_totp_signout` (expand-only): `User.totpSecret String?`,
`User.totpConfirmedAt DateTime?`.

**Changes**

- **Enroll** (Settings → Security card): generate a TOTP secret, show an
  `otpauth://` QR (vendored tiny QR renderer or the `qrcode` npm package —
  decide at build), confirm one live 6-digit code before
  `totpConfirmedAt` is set; the secret is stored encrypted-at-rest-equivalent
  (server-side only, never rendered after confirm).
- **Sign-in flow**: password OK → if `totpConfirmedAt` → challenge page for
  the 6-digit code (same lockout counter applies; timing-equalized verify);
  skip cleanly when not enrolled.
- **Disable**: password re-entry + confirm → columns cleared.
- **Sign-out-everywhere**: the Security card's button deletes every
  `Session` row for the account (the model already cascades cleanly);
  other devices fall to the login page on next request.

**Tests first**

- totp suite (pure): secret generation, otpauth URI shape, code verify with
  ±1 window drift, wrong code rejected, disabled state skips the challenge.
- actions suite (DB): enroll → confirm → sign-in challenged → correct code
  passes → sign-out-everywhere kills all sessions including the current
  device → disable requires the right password.

**Acceptance**

- [ ] Owner enrolls with a real authenticator app and signs in with a code
- [ ] A second device is signed out by the button, live
- [ ] Disable path exercised with password re-entry
- [ ] N→N+1 tests green; migration deployed to Neon (`db:deploy` with the
      pasted URL) BEFORE the code deploys — the Batch A rule
- [ ] Owner acceptance line recorded here

**2026-11-28 (Owner):** "2FA we can pass" + "we can pass too" — the Owner
chose to PASS the live verification of the enrollment flow and
sign-out-everywhere for now. The features ship enabled-and-optional (that
is the shipped default, D2); nothing blocks on them. The acceptance line
waits until a family member actually enrolls.

**Implementation notes (2026-11-28, build time):**

- The migration also carries `Session.totpPending` (the half-open state
  between password and code — every session read treats it as signed out
  and `getSessionUser` routes the half-open member to the challenge).
- TOTP is hand-rolled dependency-free (`src/lib/auth/totp.ts`) and pinned
  against the RFC 6238 reference vectors; the QR is server-rendered SVG via
  the `qrcode` package.
- The lockout message appears on the attempt that ENGAGES the lock (the
  fifth wrong code), and that same attempt deletes the half-open session —
  the next visit starts from the password step.
- `qrcode` pulled 14 pre-existing-tier npm audit notes (11 moderate /
  3 high — the dev-tree noise the audit already triaged; no action).
- Gate: 539/539, tsc, lint baseline (1 pre-existing), local build green
  (after re-learning the "use server" async-only export rule — the idle
  state moved to constants.ts). Migration applied locally; **Neon db:deploy
  must land before this code deploys** (the Batch A rule).
