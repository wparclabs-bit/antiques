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
