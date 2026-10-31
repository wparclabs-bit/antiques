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

**Status:** ready-for-agent

- [ ] `ShowcaseSetting` singleton stores collectionName, tagline, whatsappNumber, hero image reference
- [ ] Settings page edits all four; hero uploads via the existing Cloudinary pipeline (downscale + size cap respected)
- [ ] Fallbacks: placeholder name, missing tagline omitted, no number ⇒ no WhatsApp buttons anywhere
- [ ] Action tests cover create/update through the Server Actions seam
- [ ] Suite, typecheck, lint, build clean
