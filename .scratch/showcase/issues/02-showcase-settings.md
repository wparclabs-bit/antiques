# 02: Showcase settings — name, tagline, hero image, WhatsApp number

**What to build:** The four things the Showcase reads but the family owns. A
`ShowcaseSetting` singleton row (pattern-match `PricingSetting`, id `"main"`) holding:
`collectionName`, `tagline`, `whatsappNumber`, and a hero image reference (Cloudinary
`publicId` + `format`, uploaded to folder `antiques/showcase` through the existing photo
pipeline — browser downscale, 4.5 MB body cap). The Settings page gains a "Showcase"
section: three text fields + the hero upload with a preview, swappable anytime. Graceful
fallbacks when unset: placeholder collection name, no tagline, and — important —
**no WhatsApp number means no WhatsApp buttons render anywhere** (never a dead link).

**Blocked by:** 01 (the Settings page lives at `/family/settings`).

**Status:** ready-for-human

- [x] `ShowcaseSetting` singleton stores collectionName, tagline, whatsappNumber, hero image reference
- [x] Settings page edits all four; hero uploads via the existing Cloudinary pipeline (downscale + size cap respected)
- [x] Fallbacks: placeholder name, missing tagline omitted, no number ⇒ no WhatsApp buttons anywhere
- [x] Action tests cover create/update through the Server Actions seam
- [x] Suite, typecheck, lint, build clean

## Comments

**2026-10-31 (agent):** Implemented. Commit `199859b`. `ShowcaseSetting` singleton (migration `20261031145626_showcase_settings`) + `src/lib/showcase/settings.ts` (public read with defaults, never-null) + `actions.ts` (Owner-only update / hero swap / hero remove; WhatsApp stored digits-only, validated 8–16 digits) + `uploadShowcaseHero` (folder `antiques/showcase`) + Settings "Showcase" card (identity form + hero form with the shared browser downscale). **No number ⇒ no WhatsApp buttons anywhere** (whatsappEnquireUrl returns null; the button component renders nothing). 9 seam tests (settings.test.ts).

**2026-11-04 (Owner):** Accepted on Vercel — verified on the live site, looks right.
