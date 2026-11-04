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

*(Resolved 2026-11-04: the enquire-copy deviation — the pre-fill was
replaced outright by the Owner's request wording in the data-out effort.)*

### Data-out effort (`.scratch/data-out/`, 2026-11-04)

- Tickets 01–03, built before ticket 09 at the Owner's call: the backup
  command (`npm run backup` → dated `backups/<date>/` with SQL + readable
  per-piece photo folders, git-ignored), the per-item "Download photos
  (ZIP)" button (originals, Cataloged onward), and the WhatsApp rework —
  request wording with the piece link on the public page, Share-to-picker
  on every cockpit Catalog card. First production backup run done
  (2026-11-04: database.sql + 113 photos + 41 piece.txt records); the Owner
  accepted all three tickets.

### Sales research + Research page (`.scratch/sales-research/`, 2026-11-04)

- Owner-requested research, 5 tracks (Bandung places w/ consignment-vs-buyout
  fees, ranked ID channels, destination countries, ID + abroad price ranges
  per piece, both age scenarios). Shipped as `/family/research` (login-gated
  cockpit page, nav link) rendering the typed dataset in
  `src/lib/research/sales-data.ts`; 6 data tests. The full .md report and an
  Excel draft are family-private: kept local, gitignored, and a
  2026-11-05 history scrub removed an accidental copy (see
  `.scratch/sales-research/issues/01-research-and-page.md`).

### Roadmap polish via dynamic workflow (2026-11-05)

- The first dynamic-workflow build (one sequential builder subagent escalating
  Owner decisions, deterministic gates): **unset tagline shows nothing**
  (spec-conformant; Settings input no longer prefilled; Owner clears the
  stored EN line in Settings themselves) and **Owner-only Delete Item**
  (Drafts only, hard delete, type-the-name guard, Cloudinary cleanup,
  no schema change). 201/201 tests; Owner verified both on Vercel:
  "Thanks its done from my side, both are ok".

### The ledger + token adoption (`.scratch/the-ledger/`, 2026-11-05)

- Owner-adopted from the taste-skill trial: "The ledger" category cards
  replaced the walls; **new `/category/<slug>` pages** with kora-style
  numbered piece rows, set in the Family cockpit's warm-archive tokens
  (cream/rust/brass, Cormorant + Crimson — Owner chose the cockpit's live
  tokens for the public pages; the design-system skill built those tokens,
  not impeccable). Navbar + bottom bar link the pages; empty categories 404.
  A landing hero-clarity pass shipped the same day (plain what-this-is line
  + labeled WhatsApp pill). Owner verification pending.

### taste-skill trial (2026-11-05, outside the repo)

- The Owner's "can we run this" for github.com/leonxlnx/taste-skill was run
  as a controlled trial (Option C): installed user-level, a standalone page
  built at `C:\Users\user\taste-trial\` — Owner's verdict: **not their
  taste**. The skill's inspect/lint measurement tooling stays useful (it
  produced the landing's before/after measurements); its art directions are
  retired for this repo.

## Next milestone

- **VERSION 1.0.0** (2026-11-05) — v1 released 2026-11-04 (ticket 09) and the
  release milestone closed a day later with the data-out effort, the sales
  research, the roadmap-polish features and the ledger category flow, all
  Owner-verified. No milestone is scheduled; the idea parking lot below
  waits for the Owner's next word.

## Idea parking lot (post-v1 candidates, ungrilled)

- An Owner-only **Delete Item** action (removals are currently one-off
  scripts; the Catalog was designed as an archive).
- Tagline-when-unset behavior (show nothing vs. the default line).
- Fully user-defined category schemas; more fixed categories on request.
- Marketplace auto-publishing via APIs (ADR-0001 boundary decision needed).
