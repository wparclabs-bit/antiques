# Showcase — the public face of the collection

**Status:** ready-for-agent

## Problem Statement

The seller's cockpit (ADR-0001) catalogs the family's antiques and produces listing
drafts, but buyers can't see the collection anywhere: the app is login-gated, and
marketplace listings only exist for the few pieces that have been posted. The family
wants a beautiful public window — a Showcase — where anyone can browse what's for
sale, read each piece's story, and reach the family on WhatsApp. It must exist without
breaking ADR-0001's boundary: buyers view, never transact, never have accounts.

## Solution

The app gets two faces (ADR-0004):

- **The Showcase** at `/` — public, no login: an IKEA-style flat, high-contrast,
  product-led landing page with a narrow left sidebar (logo wordmark, the eight
  categories, EN·ID and light/dark toggles, a WhatsApp button), a hero (family-made
  image + yellow CTA card), and each category as a section of alternating editorial
  cards (picture left / name right, then flipped) carrying the name, a one-line story
  teaser, and "View piece →". Every Item has its own shareable public page (gallery →
  story → condition → attributes → "Enquire about this piece" WhatsApp deep link).
  On mobile the sidebar collapses to an icon-only bottom bar.
- **The cockpit** at `/family/*` — everything that exists today, moved under the
  prefix, still login-gated, still in the scholarly mahogany design-system style.

The privacy rule that keeps the wall honest: **everything outside `/family` is public
and must contain only public-safe data** — never cost basis, valuations, comparables,
SKBCB certificates, or sale records.

## Decisions (settled by grilling, 2026-10-31)

| Decision | Outcome |
|---|---|
| Name & boundary | "Showcase"; buyers view, never transact (glossary updated) |
| Audience | Fully public, findable on Google, same Vercel app |
| Visible states | Cataloged, Listed, Reserved only — Draft, Sold, Shipped never appear |
| Badges | None — Reserved looks like everything else |
| Prices | None, ever (v1) — "Enquire" opens WhatsApp instead |
| WhatsApp | Dedicated number stored in Settings; deep link pre-filled with the Item name |
| Routes | Showcase at `/`; all cockpit routes move under `/family/*`; quiet "Family login" footer link |
| Design | IKEA style (yellow `#ffdb00`, black/white, flat, 8px radius, two weights, no shadows) for the Showcase; MASTER.md (mahogany scholarly) stays for `/family`; Impeccable anti-slop rules applied throughout |
| Hero | Family-made image (≈2000×1200 landscape, subject centered) uploaded in Settings; auto yellow CTA card beside it |
| Categories | All eight always visible in the sidebar; the family fills any empty ones; a graceful "Pieces coming soon" section if one is ever empty (safety net) |
| Cards | Name + one-line story teaser (first line of the story, trimmed) + "View piece →" |
| Bilingual | EN·ID toggle, default English, remembers choice. UI translates; each Item's story = main + optional second-language story (shown in both modes when only one exists) |
| Theme | Light default + dark toggle on the Showcase, remembers choice; `/family` stays light-only |
| Item pages | Real public pages with shareable links (WhatsApp link previews via Open Graph) |

Brand name, tagline, hero image file, and WhatsApp number are **user chores** — they do
not block tickets 01–03.

## User Stories

### Visitor (public, no login)

1. As a visitor, I want to browse the collection without logging in, so I can see what the family sells.
2. As a visitor, I want items grouped by category with a narrow sidebar to jump between them, so I find what I love fast.
3. As a visitor, I want each item presented as a large editorial card — photo and name side by side, alternating sides — so every piece feels like a boutique piece, not a catalog row.
4. As a visitor, I want a one-line teaser of each piece's story on its card, so I'm drawn to open it.
5. As a visitor, I want each piece to have its own page — full photo gallery, the story, condition, attributes — so I can study it before asking about it.
6. As a visitor, I want a WhatsApp "Enquire" button (site-wide and per piece) pre-filled with the piece's name, so reaching the family takes one tap.
7. As a visitor, I want to read the site in English or Indonesian via a toggle, so language is never a wall.
8. As a visitor, I want light and dark mode, remembered between visits.
9. As a visitor on a phone, I want the sidebar to become an icon-only bottom bar, so navigation fits my thumb.
10. As a visitor, I want an empty category to show "Pieces coming soon", so nothing looks broken.

### Owner (family, login required — all in the cockpit)

11. As an Owner, I must never have cost basis, valuations, comparables, SKBCB certificate data, or sale records reachable from any public page, so family finance stays family-only.
12. As an Owner, I want Draft, Sold, and Shipped Items to never appear on the Showcase, so half-typed records and finished sales stay private.
13. As an Owner, I want to set the collection name, tagline, hero image, and WhatsApp number in Settings, so the Showcase is ours and changeable without code.
14. As an Owner, I want the cockpit unchanged at `/family/*` — same pages, same login, same style — so daily work only changes address.
15. As an Owner, I want an optional second-language story field per Item, so I can serve both audiences without doubling my typing.
16. As an Owner, I want no prices shown publicly, so buyers talk to us.

## Pre-flight

The repo currently carries uncommitted pass-2 design-system work (modified pages +
`design-system/`). Commit it before starting ticket 01 — the route restructure touches
the same files and the history should separate the two efforts.

## Tickets

- 01 — Move the cockpit under /family (ADR-0004)
- 02 — Showcase settings: name, tagline, hero image, WhatsApp number
- 03 — The public data wall: a public-safe Item query + the test that proves it
- 04 — The Showcase landing page: sidebar, hero, category sections
- 05 — The public Item page: gallery, story, enquire
- 06 — Bilingual EN·ID + the optional second-language story
- 07 — Dark mode for the Showcase
- 08 — The family's Top 5 highlight strip

## Amendments (Owner-approved during build, 2026-10-31 → 11-01)

Decisions the grill settled were later changed or extended by the Owner as
the feature met reality. The table above is the record of intent; this
section is the record of what actually shipped.

- **Empty categories hide themselves** (2026-11-01 — supersedes the
  Categories row and story 10). Owner's reversal of the grill's Q21: the
  sidebar, bottom bar, and landing show only categories with pieces, and a
  category reappears the moment its first piece is Cataloged. The
  "Pieces coming soon" state was removed entirely.
- **Bilingual orientation flipped** (2026-10-31). The grill assumed
  English-facing main fields; the Owner's titles are Indonesian-first, so
  the convention became: main Name/Provenance = what INDONESIAN readers
  see, the optional second fields = the English version. Affects
  `nameFor`/`storyFor` and the edit form's labels.
- **Named piece addresses** (2026-11-01). `/piece/<slug>` from the main
  name (stored `Item.slug`, backfilled, renames move the address); old id
  links permanently redirect. Portrait-lead photos (24 of 40 items) show
  uncropped on the piece page at their natural shape; landing cards stay
  uniform-cropped.
- **Showcase reads are edge-cached** (2026-11-01) under the "showcase" tag,
  busted by every cockpit mutation; card images serve a 600px variant. The
  cockpit remains never-cached (privacy).
- **Top-5 admin reworked** (2026-11-01): current picks always visible with
  photos; remove-any-one and add-one-at-a-time replaced the five-slot form.
- **Hero image spec revised** for the Owner's local Stable Diffusion /
  Qwen generation: 1216×832 (SDXL-native ≈3:2), WebP preferred; shipped as
  `antiques/showcase/xsegue3xy0n0satp8kzi.webp`.
- **All 40 public items renamed and given two-language stories** by
  photo-review workers (Owner-approved), fixing mislabels ("Hanger" is a
  colonial hall stand; "Guci" a teak floor vase; "Lukisan 1" a relief
  panel). Descriptions describe what is visible and the style only — real
  history remains the family's to add.
- **The hero was redesigned live** (2026-11-01, Owner's sketches): the side
  navbar became a blended top navbar — transparent with white text over the
  hero, solid after scroll or on piece pages; the phone keeps its icon
  bottom bar. The hero went full-screen: the family photo with **Side
  Rays** (react-bits, MIT) shimmering from the top-right, and the CTA card
  — white at 5% opacity, white text, "You can contact us at" beside the
  official WhatsApp icon in WhatsApp green — pinned bottom-left.
- **Top 5 became Top 6, displayed as carousels** (2026-11-01): a circular
  ring on desktop (drift + drag), a depth stack on phones (swipe to browse,
  tap to open — tap-vs-swipe detected by pointer travel).
- **The Furniture split** (2026-11-01): Seating, Tables, Cabinets & Storage,
  and Decor took the 39 pieces by name pattern; Furniture remains a valid
  category for misc pieces and the Showcase hides it while empty.
- **The brand line went bilingual** (2026-11-01): optional Indonesian
  collection name and tagline in Settings (`collectionNameAlt`/
  `taglineAlt`); ID visitors see them, EN visitors keep the originals —
  the singleton's orientation is mirrored from the items' (main = English
  here, because the English brand line was chosen first).

- **The ledger + category pages** (2026-11-05): the alternating category
  walls were REPLACED by "The ledger" cards after the Top picks (photo,
  category name, piece count — grayscale with warm tints), each opening a
  new `/category/<slug>` page where every piece is a numbered editorial row
  (kora.framer.media flow: 01 · material pill · Cormorant name · story
  teaser · attribute chips · photo) set in the Family cockpit's warm-archive
  tokens per the Owner's choice. Navbar + phone bottom bar link the pages;
  empty categories 404. Unset tagline shows nothing (2026-11-05, Owner
  decision — the default line is gone and the Settings input no longer
  pre-fills).
