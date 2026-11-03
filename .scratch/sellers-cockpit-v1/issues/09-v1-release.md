# 09: v1 release

**What to build:** The "we can really use this" ticket: the whole suite green end-to-end from a fresh checkout, the rates table and FX seeded with researched defaults, the app verified on an Android browser including camera upload, family Cataloger accounts invited and working, and a short runbook so the app can be run, tested, and extended without archaeology.

**Blocked by:** 07, 08, 10 (the facelift lands before release — the Owner wants v1 to ship looking right).

**Status:** done

- [x] The full test suite passes end-to-end from a fresh checkout
- [x] The rates table and FX rate are seeded with the researched defaults
- [x] The app is verified usable on an Android browser, including photo upload from the camera
- [x] Family accounts are invited and functioning (amended 2026-11-04:
      "Cataloger" was the role ADR-0003 removed — the Owner chose family
      members as full-rights Owners, invited via the Settings form)
- [x] A short runbook exists: running the app, running tests, deploying, and how to add a category template later

## Acceptance

**2026-11-04 (Owner):** Both remaining items done — Android phone check
(including camera photo upload) and the first family member invited as an
Owner and logged in. **v1 is released.**

## Comments

**2026-11-04 (agent):** Three of five boxes closed:
- **Fresh checkout**: cloned the repo to a clean directory, `npm install`,
  full suite — **186/186 green** (the clone was deleted after the check).
- **Seed on production**: verified from the production backup dump itself —
  9 ForwarderRate rows (DHL / Pos / Sea × Asia / Europe / North America),
  marketplaces, pricing settings all present. Verify-only, as predicted.
- **Runbook**: `RUNBOOK.md` at the repo root — run / test / deploy / backup
  (incl. restore) / add-a-category / fresh-clone check, in plain language.

Remaining (both the Owner's): the Android phone check (camera photo upload)
and the family-accounts item — which predates ADR-0003's one-role decision
and needs the Owner's call (invite extra accounts as Owners, or record the
item as superseded by ADR-0003).

**2026-11-04 (Owner decision + agent check):** "Family as Owners" chosen —
new family members will be invited as full-rights accounts, exactly what
ADR-0003 already means. No code needed: the Owner-only
`inviteFamilyMember` action and its Settings form have existed since the
cockpit build (`/family/settings`). The Owner invites each member there
(name + email + password ≥ 8 chars); the box is ticked once the first
family invite logs in successfully. Runbook pushed to GitHub after the
Owner couldn't see it (it existed locally but the push had lagged).
