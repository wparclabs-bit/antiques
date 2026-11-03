# Spec: data-out — backup, photo export, WhatsApp buttons

**Status:** ready-for-agent
**Date:** 2026-11-04 · Grilled with the Owner over 4 rounds (all answers recorded in session).
**Order:** built BEFORE ticket 09 (v1 release), per the Owner's call.

## Problem Statement

The family's collection lives entirely in the cloud (Neon database, Cloudinary
photos) and nothing of it exists on the family's own PC. If a cloud account
fails, the family loses its archive. There is also no convenient way to take
a piece's photos offline (the only ZIP export requires a marketplace listing),
and the WhatsApp touch-points don't match how the family actually uses the
site: visitors should reach the family about one specific piece in one tap,
and the family should be able to push a piece into their own WhatsApp chats
from the cockpit.

## Solution

Three features, all "getting the data out":

1. **Backup command** — the Owner runs one command on their PC
   (`npm run backup`) and gets a dated folder `backups/<yyyy-mm-dd>/`
   containing the full production database as one SQL file plus every photo
   (items, showcase hero, certificate scans) in readable, per-piece folders.
   The live site is untouched — this is a copy, not a move.
2. **Photo ZIP export** — a "Download photos (ZIP)" button on each cockpit
   item page, visible from Cataloged onward, delivering that item's photos
   at original quality in one click.
3. **WhatsApp buttons** — the public piece page keeps its ONE per-item
   button, reworded so a visitor requests that specific piece by name with a
   link; the landing page's general contact button stays as is; and each
   cockpit catalog card gains a Share button that opens WhatsApp with the
   message pre-typed and lets the family pick any chat or contact.

## User Stories

1. As the Owner, I want to run one command on my PC, so that a complete copy
   of the family's data is saved without touching the live site.
2. As the Owner, I want each backup in its own dated folder, so that old
   backups are never overwritten.
3. As the Owner, I want the production database as a single SQL file, so
   that it can be restored into any Postgres, not just our app.
4. As the Owner, I want every photo in the backup, so that the pictures —
   the irreplaceable part — are safe at home too.
5. As the Owner, I want photos grouped in a folder per piece, named after
   the piece, so that I can find anything without opening the app.
6. As the Owner, I want photos inside a piece's folder numbered in their
   position order, so that the backup mirrors the app's ordering.
7. As the Owner, I want the showcase hero image and SKBCB certificate scans
   in the backup too, so that compliance evidence is archived with the rest.
8. As the Owner, I want an index file mapping folder names to item names, so
   that the backup is self-explanatory to any family member.
9. As the Owner, I want backups excluded from git, so that hundreds of MB of
   family data never end up on the public GitHub repo.
10. As the Owner, I want a clear error message when a prerequisite is
    missing (no database URL, Docker not running), so that a failed backup
    tells me what to fix instead of crashing.
11. As the Owner, I want the backup documented in the runbook, so that I can
    run it months from now without asking anyone.
12. As the Owner, I want a "Download photos (ZIP)" button on each item's
    cockpit page, so that I can take a piece's photos offline in one click.
13. As the Owner, I want the ZIP to carry the photos at original quality, so
    that safekeeping copies lose nothing.
14. As the Owner, I want the button hidden while a piece is still a Draft,
    so that unfinished records don't pretend to be exportable.
15. As the Owner, I want the button to stay available for Sold and Shipped
    pieces, so that the archive remains exportable after a sale.
16. As the Owner, I want the ZIP file named after the piece, so that
    downloads in my Downloads folder are recognizable.
17. As a visitor, I want one WhatsApp button per piece that opens a chat
    with the family about THAT piece, so that I never have to explain which
    item I mean.
18. As a visitor, I want the message pre-filled with the piece's name and a
    link to its page, so that the family sees exactly what I'm asking about.
19. As a visitor, I want the message in my chosen language (EN or ID), so
    that I can write to the family comfortably.
20. As a visitor, I want no WhatsApp button rendered at all when the family
    hasn't configured a number, so that I never hit a dead link.
21. As a visitor, I want the landing page's general contact button to stay
    as it is, so that I can ask questions that aren't about one piece.
22. As the Owner, I want a Share button on each card in the cockpit
    catalog, so that I can push any piece into a WhatsApp chat from where I
    manage it.
23. As the Owner, I want the Share button to open WhatsApp WITHOUT a fixed
    number, so that WhatsApp lets me pick the chat, group, or contact.
24. As the Owner, I want the share message to carry the piece's name, the
    first line of its story, and the public link, so that the chat knows
    what it's looking at (the link's preview card shows the photo).
25. As the Owner, I want the share message written in the family's own
    language (the pieces' main fields, Indonesian), so that it reads
    naturally in family chats.
26. As the Owner, I want both buttons to work the same on my phone and on
    PC, so that sharing doesn't depend on which device I picked up.

## Implementation Decisions

- **Backup is a local script, not a website button** (Owner decision,
  round 2): a Node script behind an npm script, run on the Owner's PC. This
  sidesteps serverless time/size limits for a 100–400 MB archive and streams
  straight from Neon + Cloudinary to disk.
- **Destination and layout** (Owner decision): repo-root
  `backups/<yyyy-mm-dd>/` with `database.sql`, `photos/<item-slug>/photo-N.<ext>`
  (position order), certificate scans inside their item's folder, the hero
  under its own folder, and an `index.txt` mapping folders to item names.
  *(Amended 2026-11-04 during the code review, per Owner feedback: the
  folder gains a same-day sequence — `backups/<yyyy-mm-dd>-01`, `-02`, … —
  so reruns never mix; and every file inside a piece's folder is named
  after the piece: `<item-slug>-1.<ext>`, …, `<item-slug>.txt`,
  `<item-slug>-certificate.<ext>`, hero `_showcase/_showcase.<ext>`.)*
- **The database dump uses pg_dump executed inside the project's Docker
  Postgres image** against the pasted Neon URL — no local Postgres install
  needed, output is a standard SQL file. The Neon URL is pasted per run via
  the environment and never stored in the repo (established practice).
- **The backup's mapping logic is a pure module** — production rows in,
  backup plan out (folder paths, file names, manifest lines) — with the
  I/O (spawning pg_dump, downloading files, writing to disk) in the script
  shell around it. This mirrors the repo's pure-core/thin-I/O pattern.
- **Cloudinary access**: originals are pulled from their unsigned CDN base
  URLs. *(Amended 2026-11-04 during the code review: the file listing comes
  from the database's own rows — Item photos, SKBCB scan fields, and the
  ShowcaseSetting hero — not the Cloudinary Admin API as first written.
  The database is the source of truth for everything the app manages;
  Cloudinary assets no DB row references are not backed up, and they do not
  appear in the app either. No Admin API call site exists.)*
- **`backups/` goes into .gitignore** (Owner approved in the playback).
- **Photo ZIP export extends the existing export module** beside the
  listing-kit builder, reusing its zip-and-fetch patterns, served by a new
  session-guarded cockpit download route. The ZIP is the item's slug plus
  "photos"; files inside are `photo-1`, `photo-2`, … in position order.
  *(Amended 2026-11-04 per Owner feedback: the ZIP is `<piece>.zip` and its
  files are named after the piece — `<piece>-1.jpg`, `<piece>-2.jpg`, … —
  matching the backup's naming.)*
  Originals here mean the stored originals (the app uploads browser-
  downscaled images ≤10 MB each), so a full ZIP stays a few MB — inside
  serverless limits.
- **Button visibility**: state gate at render time — hidden for Draft,
  visible for Cataloged, Listed, Reserved, Sold, and Shipped.
- **WhatsApp request rework** (Owner decision, round 4): the piece page
  keeps exactly ONE button (the existing pill); only its pre-filled message
  changes, to "Hello! I would like to request this piece: "[Name]" <link>" /
  "Halo! Saya ingin menanyakan barang ini: "[Name]" <link>". The link is the
  piece's public page. The button label itself is unchanged. The landing
  page's general contact button is untouched.
- **WhatsApp share (cockpit)** (Owner decisions, rounds 3–4): a Share button
  per catalog card opens `wa.me` with text only and NO number — WhatsApp's
  own chat picker takes over ("check our contact number from WA"). Message:
  "What do you think of "[Name]"? <first story line> <link>" / "Menurutmu
  bagaimana "[Name]"? <baris cerita pertama> <link>", built from the main
  (Indonesian-facing) name and main story fields — family-chat language.
  The link is the piece's public slug URL on the live origin.
- **Dictionary discipline**: every new visitor-facing string enters the
  bilingual EN·ID dictionary (compiler-derived key type), and the message
  builders stay pure functions beside the existing enquire-message builder.
- **No-number rule preserved everywhere**: no stored number ⇒ no public
  button (existing rule); the cockpit share needs no number by design.

## Testing Decisions

- Good tests assert external behavior through existing seams, never
  internals. Prior art: the export module's tests (ZIP contents asserted by
  loading the produced archive), the showcase settings seam tests (Next
  transport mocks), and the pure-module suites (listing floors, drafts).
- **Backup**: the pure plan builder gets a unit suite — per-item folders
  with position-ordered photo names, certificate scans landing in their
  item's folder, the hero in its own, manifest/index lines, and the date
  folder name. The script shell (spawning pg_dump, file writes) stays thin
  and untested, like the repo's other one-off scripts.
- **Photo ZIP**: extend the export module's suite — ZIP contents (file
  names in order, real bytes fetched), Draft rejection, signed-out
  rejection — mirroring the listing-kit tests.
- **WhatsApp**: unit tests for the message builders (name, story line, and
  link present; EN and ID variants) and the share URL builder (text encoded,
  no number parameter); the piece page's reworded message is covered by the
  builder test rather than a render test, consistent with the current suite.
- All suites run via the standard test command (sequential, real local test
  database where the seam needs it).

## Out of Scope

- Scheduled/automatic backups (the command is manual on purpose).
- A restore script or restore UI (the SQL file restores with standard
  Postgres tooling; documented in the runbook only).
- Changing the landing page's general WhatsApp button or its message.
- The parked findings (unset-tagline behavior, swipeable gallery, enquire
  copy "from"→"on") — untouched here.
- Marketplace auto-publishing, Instagram/other share targets (the cockpit
  button is WhatsApp-only by the Owner's "straight to WhatsApp" decision).

## Further Notes

- Sequencing: this effort lands BEFORE ticket 09 (v1 release); the backup
  command becomes a section of the runbook ticket 09 writes.
- Deployment note: the backup command never runs on Vercel — it is local
  tooling. The ZIP route and WhatsApp changes deploy normally.
- Windows gotcha to respect in the script: Git Bash mangles absolute paths
  passed to Docker volumes; the script must pass Windows-safe paths.
- The Owner pastes the Neon pooled URL per session; the runbook must show
  the exact command shape without storing any secret.
