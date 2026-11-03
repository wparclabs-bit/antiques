# Roadmap — Antiques

The living plan. Worked with the Matt Pocock skill workflow:
grill-with-docs → spec → tickets → implement (TDD at the Server-Actions
seam) → code review → deploy → Owner verifies on Vercel → acceptance lines.

**Live site:** https://antiques-nine.vercel.app — public Showcase at `/`,
family cockpit at `/family` (ADR-0004).

---

## Shipped

### Seller's Cockpit v1 (`.scratch/sellers-cockpit-v1/`)
- Tickets 01–08 + 10: catalog, comparables & valuation, lifecycle + SKBCB
  export gate, shipping & Price Floor, listing drafts, sales archive, social
  marketing, the pass-1 dashboard rework and pass-2 "warm archive" restyle.
- Showcase (`.scratch/showcase/`, tickets 01–08 + build-era amendments):
  public landing at `/` — full-screen hero (family photo + Side Rays,
  blended transparent navbar, white CTA card with the WhatsApp icon), the
  furniture split (Seating / Tables / Cabinets & Storage / Decor),
  public piece pages (`/piece/<name>`, portrait-true photos), privacy wall
  (ADR-0004), bilingual EN·ID down to the brand line, second-language names
  & stories, dark mode, the Top-6 highlight carousel (ring on desktop,
  depth stack on phones), edge caching + 600px card images, empty
  categories hidden automatically, all 40 pieces renamed and storied in
  both languages. Owner accepted all eight tickets on Vercel (2026-11-04).

## Awaiting the Owner

- **Tagline decision**: "Pieces that tell a story." currently shows publicly
  as the default; the spec says an unset tagline should show nothing (spec
  review finding, parked).
- **Fill in over time**: English names & stories per piece, real family
  history for pieces that have it, the empty categories (Ceramics, Books,
  Watch, Pen, Fashion, Other — they reappear on first cataloged piece).

## Parked (spec-review findings, Owner said "spec later")

- Gallery is click-to-swap; ticket 05's wording said "swipeable".
- Mobile bottom bar carries 8 category icons; toggles live in the top
  header (documented deviation from "same contents, icons only").
- Enquire pre-fill says "from your Showcase" (spec wrote "on your Showcase").

### Data-out effort (`.scratch/data-out/`, 2026-11-04)

- Tickets 01–03, built before ticket 09 at the Owner's call: the backup
  command (`npm run backup` → dated `backups/<date>/` with SQL + readable
  per-piece photo folders, git-ignored), the per-item "Download photos
  (ZIP)" button (originals, Cataloged onward), and the WhatsApp rework —
  request wording with the piece link on the public page, Share-to-picker
  on every cockpit Catalog card. First production backup run done
  (2026-11-04: database.sql + 113 photos + 41 piece.txt records); the Owner
  accepted all three tickets.

## Next milestone

- **Ticket 09 — v1 release** (`.scratch/sellers-cockpit-v1/issues/09-v1-release.md`):
  3 of 5 checklist items done (2026-11-04): fresh-clone suite green (186/186
  from a clean checkout), production rates/FX seed verified (via the backup
  dump), `RUNBOOK.md` written. Remaining, both the Owner's: the Android
  phone check (camera photo upload) and the family-accounts item (predates
  ADR-0003's one-role decision — needs the Owner's call).

## Idea parking lot (post-v1 candidates, ungrilled)

- An Owner-only **Delete Item** action (removals are currently one-off
  scripts; the Catalog was designed as an archive).
- Tagline-when-unset behavior (show nothing vs. the default line).
- Fully user-defined category schemas; more fixed categories on request.
- Marketplace auto-publishing via APIs (ADR-0001 boundary decision needed).
