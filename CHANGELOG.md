# Changelog

The increments of product features, newest first, in plain language. Each
entry is something a family member can see or do on the site. Technical
detail lives in the tickets (`.scratch/*/issues/`), the spec amendments
(`.scratch/showcase/spec.md`), the ADRs (`docs/adr/`), and the git history.

Live site: https://antiques-nine.vercel.app — Showcase at `/`, cockpit at
`/family` (login).

**Current version: 1.0.0** (2026-11-05) — the Showcase, cockpit, backup
ritual, sales research and the ledger category flow, verified by the Owner.

## 2026-11-28 — Watermark on the public showcase (anti photo-theft)

- **Public photos carry a diagonal site watermark** (`antiques-nine.vercel.app`,
  bottom-left → top-right, 30% opacity, sized to the image) — a stolen
  screenshot now advertises where it came from. It is a derived URL
  transformation: the stored originals, the marketplace listing kits, the
  ZIP downloads and the backups all stay **clean**, because eBay & co.
  refuse watermarked listing photos and the family's transfers must be
  pristine. Reversible in one line.

## 2026-11-28 — Phase 5 step 4: find and clear orphan Cloudinary files

- **Settings → Maintenance**: one button scans the Cloudinary folders and
  lists the files the database no longer knows about — leftovers from
  interrupted deletes or manual uploads. Deleting is deliberately manual:
  the card asks you to type the exact number of files you are removing,
  files a record still uses are always skipped (even if the form lied),
  and every deletion writes a line to the audit log. The same scan runs
  read-only from a PC: `DATABASE_URL="<neon pooled>" npx tsx
  scripts/scan-orphans.ts` — the first production run (2026-11-28) came
  back **clean**.

## 2026-11-28 — Phase 5 step 3: optional two-factor sign-in + sign-out-everywhere

- **Every family member can now switch on two-factor sign-in** (Settings →
  Security): scan a QR with any authenticator app, confirm one 6-digit
  code — and from then on sign-in asks for a fresh code after the
  password. Wrong codes burn the same 15-minute lockout as wrong
  passwords. It is **optional per member** (a lost phone must never halt
  the family trade), and turning it off requires the member's own
  password. New: **Sign out on every device** — one button logs out every
  browser, this one included, so a stolen tab cannot survive it.

## 2026-11-28 — Phase 5 step 2: the cockpit gets a Content-Security-Policy (report-only)

- **Browser-side lockdown for the cockpit, in listen-first mode**: every
  cockpit page now ships a Content-Security-Policy in report-only mode —
  scripts must carry a per-request cryptographic nonce, nothing may frame
  the cockpit, and only Cloudinary images plus the Sentry error transport
  load from outside. Nothing is blocked yet (violations are reported to the
  browser console); once the family browses for a day with a quiet console,
  the same policy flips to enforcing. The public Showcase stays out of
  scope for now: its pages are edge-cached, and a per-request nonce cannot
  match cached HTML — a cache-safe design there is deferred with that
  reason.

## 2026-11-28 — Phase 5 step 1: certificate scans become signed links

- **The SKBCB certificate scan is no longer a public link**: scans upload
  as signed-delivery-only (`access_mode=authenticated` — born restricted,
  no console flip ever needed), the cockpit and API serve signed URLs, and
  the backup command signs its certificate downloads too. Anyone holding a
  bare URL — or a publicId alone — gets refused (proven live: bare 401,
  signed 200). This closes the last open item from the 2026-11-06 security
  audit's in-code list.

## 2026-11-28 — Cockpit search and filters stay in the cockpit

- **Two cockpit forms fixed**: the item page's shipping floor-filter and
  the dashboard's search form both posted to the wrong address — the first
  to a dead route (404), the second to the public landing page (dropping
  the family out of the cockpit with filter settings the landing ignores).
  Both now reload the correct cockpit page with their filters applied. A
  new guard test walks every cockpit form so a wrong target can't ship
  again.

## 2026-11-28 — Category pages readable again (the see-through cards fix)

- **The desktop category pages bleed no more**: on `/category/<slug>` the
  stacked cards had quietly lost their panel background (a CSS build quirk
  mangled the style — the browser threw it away), so piece names and
  stories printed on top of each other. The cards now use the site's own
  warm panel token (the same `#fffdf8` as the phone cards) and follow dark
  mode properly. 505/505 tests (one new regression guard), deployed.

## 2026-11-17 — Phase 4 complete: channels, rates, identity, posting log, ZIP exports (PR 4.4)

- **The maintenance chores are scriptable too**: with a `settings:write` token, a script can add a marketplace (fee defaults to 0 like the form), edit fees and names, upsert forwarder rates by their forwarder-plus-zone key, replace the pricing margin and FX rate, and rename the collection identity — the public Showcase cache revalidates exactly like a form save. A `catalog:write` token logs social posts; an `export:run` token pulls a real ZIP of photos in the backup naming (≤25 pieces per call). The region of a marketplace is set once and never editable — the wire refuses what the forms refuse.
- **Phase 4 is complete**: every write the OpenAPI contract marks is shipped; the API now covers 14 + 7 = 21 write endpoints plus the Phase 3 reads.

## 2026-11-17 — Phase 4: the family's scripts can now WRITE (`npm`-less API writes, PR 4.1–4.3)

- **Scripts can record a dealer trip end to end**: with a token minted in
  Settings → API access (scopes `catalog:write` + `finance:read`), a
  PowerShell loop can now record the sale (`PUT /api/v1/items/{id}/sale` —
  the piece becomes Sold), set the price range, log the comparable
  evidence, open and close listings, and walk the lifecycle — all with the
  same gates the cockpit forms run (the SKBCB export gate refuses an
  uncertified international listing with the family's own message).
- **Catalog writes too**: create drafts, edit records, upload photos, and
  delete a draft (typed-name confirm, exactly like the cockpit button) —
  14 write endpoints in total, each rate-limited (30 writes/minute per
  token), each leaving one audit row that names the token.
- **Safe by design**: every write rides the same code the cockpit uses
  (one use-case layer — no second path around the rules); unsafe calls can
  carry an `Idempotency-Key` so a network retry replays instead of
  duplicating; every answer carries its request id. The remaining tail
  (settings writes, social posts, ZIP exports) stays parked until a script
  needs it.

## 2026-11-16 — Flat export: the whole collection in one folder (`npm run export-flat`)

- **New family command**: `npm run export-flat` takes the newest backup and
  flattens it into `exports/flat-<date-NN>/` — every photo and text record
  in ONE folder, no subfolders, every file named after the piece's
  Indonesian title plus the photo number (e.g. `Bingkai Ukir Besar Mahoni
  Tua-1.jpg`). Reads only — the backup itself is never touched; needs no
  database or Docker. Made for sharing the collection with family.

## 2026-11-07 — Sign-in hardening (batch A) · input caps (batch C) · photo/export resilience (batch E) · password management · architecture pack · CI robot

- **Fix (second incident, same hour)**: the deployment bundle was silently including local-only folders (the backup archives among them). Deployments now carry an explicit exclusion list; the health endpoint correctly reports no backup timestamp on the platform — backups live on the family PC and the encrypted offsite copy, by design.
- **Fix (incident, 2026-11-07)**: a Phase 2 change briefly redirected anonymous visitors — including the public Showcase and the health endpoint — to the login page. Caught by the deploy smoke within minutes; the gate is now pathname-scoped and pinned by regression tests. Any visitor who saw a login page on the Showcase address: it is fixed.
- **API tokens exist (Phase 3 begins)**: Settings → API access can now mint script tokens — named, scope-limited, shown in full exactly once, stored as a hash only, and revocable on the spot. They do not open any doors yet; the doors they will open arrive next.
- **The health endpoint shares less (ticket 01)**: the public /api/health now answers only what the uptime pinger needs — is the site up, is the database reachable. The operational details (backup timestamp, piece counts) are for signed-in family logins.
- **The restore path is rehearsed (Phase 2 closes)**: the first restore drill ran end to end — a backup's checksum verified, the database rebuilt from it in under a second, every row count matching. Downtime budgets are now written down: backups restore within 4 hours, a bad deploy rolls back in 5 minutes.
- **Two safety nets for the road (Phase 2 continues)**: schema drift between the migrations and the code models now fails CI automatically (proven: a planted drift turned the pipeline red), and uncaught errors flow to Sentry with the request correlation id attached once the free-tier DSN is configured (setup in RUNBOOK).
- **The money reads arrive behind their own gate (Phase 3 continues)**: script tokens with the price scope can now read the evidence list, the valuation history, the sold ledger (with paging, date and marketplace filters, and the same cheap re-fetch checksum), and a piece's offer list. Tokens without the price scope get a clean refusal — money stays money.
- **The API's contract is now tested, not just written (Phase 3 continues)**: every error answers in one standard shape (with a correlation id in both the body and the header), the response shapes are asserted against the OpenAPI contract, and a sweep walks every endpoint with anonymous, scoped, and revoked tokens to prove the doors open and close exactly as documented.
- **The API's doors are open — read-only (Phase 3 continues)**: script tokens now reach /api/v1 — the catalog list (with paging, filters and a checksum for cheap re-fetches), any piece's dossier, its photos in order, and the public showcase payload. Pieces without the price scope answer without any money fields, exactly like the site's own privacy wall.
- **Backups now phone home (PR 13)**: each backup reports its manifest to the platform, so the health endpoint's backup timestamp is true even from the hosting side — and the nightly staleness watch acts on real reports. The report channel keeps the last 14 reports and never lets a failed report fail the backup itself.
- **A daily automatic housekeeper (Phase 2 continues)**: an overnight job (03:00 UTC, secret-gated) purges expired sign-in sessions, watches for backups older than 36 hours, and reports unused or stray photo-storage entries — reporting only, never deleting. Backups can also ship an encrypted copy to Google Drive automatically (setup in RUNBOOK); the drive never sees unencrypted data.
- **The family archive keeps a tamper-evident diary (Phase 2 continues)**: cataloging, lifecycle steps and recorded sales now write an append-only audit entry in the very same transaction — who did what, before and after, tied to the same correlation id the logs use. A failed action writes nothing.
- **Backups now verify themselves, and the app has a pulse**: every backup writes a manifest — when it ran, row counts per table, photo success/failure, and the checksum of the database dump. A public health endpoint (/api/health) reports the live status without exposing any private data.
- **The app can now explain itself (Phase 2 begins)**: every sign-in attempt, catalog action and sale is logged with a correlation id that also rides the response header — a report of "something went wrong" now pins the exact log line. Secrets and database URLs are redacted from logs automatically.
- **Backups keep their secrets (batch F)**: the database password no longer appears in the backup command's process listing — it rides in a private credential file that exists only for the dump and is deleted after. The local development database now listens on this machine only, and backup files carry locked-down permissions where the platform supports it.
- **Safer photos, exports and price math (batch E)**: the 10-photos limit is now race-proof (two fast uploads can no longer sneak in an eleventh, and a lost race cleans up its own upload); cataloging re-checks completeness atomically so a live item can never strand incomplete; huge category exports (100+ pieces) are refused with a clear message instead of timing out; and a 100% fee or a zero exchange rate shows a dash instead of an infinite price.
- **Cataloged pieces are completeness-locked (batch D — behavior change)**: Cataloged and listed pieces are now completeness-locked: an edit that would leave a non-DRAFT piece missing required fields or photos is refused until the gaps are filled. Drafts stay fully editable. Removing photos from SOLD pieces remains allowed for cleanup. This protects live listings from accidental data loss.
- **Hardened response headers (batch B)**: every page now ships with the standard web armor — no framing by other sites, no content-type sniffing, no referrer leakage, HTTPS enforced for two years, and camera/microphone/location explicitly off-limits.
- **Tidier data at the door (batch C)**: story/condition/name fields cap at
  500 characters; absurd attribute numbers (the kind that turn price math
  into Infinity) are refused; SVG files are rejected before upload even
  though they look like images; currency codes are checked letter-by-letter
  so a Turkish keyboard can't sneak a lookalike past; and a sale recorded
  "today" before 7am is no longer falsely rejected for being "in the
  future".
- **Forgot a password? No problem**: Settings → Family now has **Change my
  password** (needs your current one) and **Reset a member's password**
  (hands them a fresh one and signs their other browsers out). The emergency
  database recipe is written down in RUNBOOK.
- **Stronger passwords, silently**: every family account's stored password
  hash now upgrades itself to a modern-strength format the first time that
  member signs in — no action needed, old passwords keep working.
- **Sign-in lockout**: 5 wrong attempts in a row lock an account for 15
  minutes (then it unlocks itself); while locked, sign-in is refused
  instantly. New invites cap the name at 100 characters and the password at
  128.
- **Language cookie hardened**: the EN·ID preference cookie is now invisible
  to page scripts (HttpOnly) and secure in production.
- Nothing else changes on the site — the catalog, showcase and exports are
  untouched.
- **CI robot installed (Phase 1, PR 1)**: every change on GitHub now passes
  typecheck, lint, the full test suite (against a real Postgres), a
  production build, an OpenAPI spec lint, a secret scanner (gitleaks) and a
  runtime-dependency alarm — automatically, before anything can be merged.
- **ADR-0005 accepted** (`docs/adr/0005-rest-api-v1.md`): the cockpit keeps
  its fast form flow (Server Actions), and a versioned read-first REST API
  (`/api/v1`) will be added later for scripts and tools — write access only
  after tokens, scopes and safeguards exist. Rejected with recorded reasons:
  microservices, GraphQL, tRPC, always-on tracing.
- **New `docs/architecture/` pack (15 documents)**: target architecture, an
  honest maturity assessment, the API v1 design + machine-readable OpenAPI
  spec, security / observability / reliability / data-governance / testing /
  CI-CD plans, a 6-phase roadmap, and the execution plans for Phase 1
  (CI + security hardening) and the API's first read-only slice.
- Phase 1's entry criteria are now checkable in `13_STEP2_CLOSURE.md`;
  criterion ① is this commit.

---

## 2026-11-06 — Security-audit fixes (run-1)

- **Export gate hardened**: a live international offer can no longer end up
  on an uncertified 50+ item by activating first and flipping the age flag
  afterwards — the item edit now re-checks the certificate gate while any
  international offer is live (the audit's "third seam").
- **Local tooling**: the auto-run scan hook in the local agent config was
  removed (it fetched an unpinned package from the internet on every edit);
  local-only, never shipped.
- **Hygiene**: scratch/audit artifacts and key material are now git-ignored
  so they can never ride along on a deploy.

---

## 2026-11-05 — Mobile reading fixes

- **Category cards on phones show their full description** — the card-
  stacking effect is now desktop-only; phones get the same cards as a
  plain, fully-visible stack (nothing clipped mid-sentence).
- **The phone bottom bar rebuilt to a tight 36px strip** — 22px icons,
  centered, no wasted space.

## 2026-11-05 — "We are selling the furniture," said out loud

- **The hero card now declares it**: a green-dot line — "Pieces available
  for sale" — under the contact row.
- **The Collection section says it too**: "Every piece is for sale — ask us
  about any of them." under the heading.
- **Category rows carry honest availability chips**, driven by the real
  catalog state: Available (Cataloged) · Listed · Reserved — they update
  themselves as the family moves pieces through the workflow. Sold pieces
  never appear at all. All three are bilingual (EN·ID).

## 2026-11-05 — The ledger: category pages in the archive style

- **The landing's category walls became "The ledger"**: after the Top picks,
  four category cards (photo, name, piece count) — clicking one opens the
  category's own page.
- **New category pages** (`/category/seating`, `/category/tables`, …): every
  piece as a **numbered editorial row** — 01, 02, 03… with its material as a
  pill, its name in Cormorant Garamond, its story teaser in Crimson Pro,
  attribute chips (period, origin, dimensions) and its photograph — after the
  kora.framer.media flow the Owner picked, set in the Family cockpit's own
  warm-archive design tokens (design-system/antiques/MASTER.md).
- The navbar and the phone bottom bar now open these category pages; the
  piece pages are unchanged; empty categories 404 (they were already hidden).
- The public site now carries the warm-archive faces (Cormorant Garamond +
  Crimson Pro) on the ledger cards and category pages — and the **landing
  itself adopted the cockpit's live color tokens**: cream ground `#faf6ef`,
  warm ink, rust `#9a3412` accents and action buttons, brass numbers,
  parchment panels. The hero photo, Top picks and WhatsApp green are
  untouched; dark mode unchanged.

## 2026-11-05 — Landing revamp: the hero explains itself

- **The hero card now says what the site is**: a plain line under the
  collection name — "Colonial-era teak from our family home in Bandung —
  ask us about any piece" (Indonesian on ID mode) — so a first-time visitor
  knows what they're looking at even before reading the tagline.
- **The WhatsApp action is now a labeled pill** (icon + "WhatsApp us") in
  the hero card instead of a bare icon — impossible to miss.
- **On phones, the Top-picks accordion panel titles wrap** instead of
  truncating mid-name ("…Storage Chest B…"), and the panels lost their
  heavy shadow — cleaner stack, full names readable.
- Rolled back? The pre-revamp state is tagged `landing-pre-revamp` on
  GitHub, and every Vercel deployment is retained.

## 2026-11-05 — Delete Item + the tagline rule

- **Wrong or duplicate records can now be removed in the app**: an
  Owner-only **Delete** on an item's page — works on **Drafts only** (the
  Catalog stays an archive: Cataloged, Sold and Shipped pieces can never be
  deleted), deletes the record, its photos and stored originals for real,
  and unlocks only after you **type the piece's name**. A recent backup
  remains the safety net.
- **The tagline rule now follows the spec**: when no tagline is set, the
  public hero shows nothing instead of a default line — and the Settings
  form no longer pre-fills text you never typed.
- Built through the first dynamic workflow (a builder agent that asked the
  Owner the design questions mid-build); full gates green.

## 2026-11-04 — Sales research + the Research page

- **The family's selling questions got a full research pass** (5 tracks: Bandung
  consignment/buyout places with fees, ranked selling channels for Indonesia,
  best destination countries with export feasibility, and price ranges per
  piece — in Indonesia (Rp) and abroad ($), each priced BOTH ways: as-antique
  vs as-new-build, since the family is still confirming ages). Highlights:
  dealers pay ≈40–50% of ask; the USA/Netherlands/Australia are the top
  destinations; the story you can document is worth 3–5× abroad.
- **New cockpit page: `/family/research`** (nav → "Research") — the whole
  research as living tables: all 40 pieces with price ranges both scenarios,
  Bandung places, ranked channels and destinations, and a condition-adjuster
  cheat-sheet for the walkthrough. Login-gated like the rest of the cockpit —
  it is the family's negotiation playbook and is never public.
- The detailed report file and an Excel draft stay **local-only on purpose**
  (public repo) — the cockpit page is the family-facing copy.

## 2026-11-04 — v1 RELEASED 🎉

- **The antiques app is officially version 1.** The full cockpit + Showcase
  suite passed from a fresh clone (186/186 tests), the production rates
  were verified, the runbook exists (`RUNBOOK.md`), a real Android phone
  photographed and uploaded a piece, and the first family member logged in
  with their own Owner account. From here, new work is the family's choice
  — see the roadmap's idea parking lot.

## 2026-11-04 — Data out: backup, photo export, WhatsApp buttons

- **The family's data now has a home copy**: one command on the Owner's PC
  (`npm run backup`) writes a `backups/<date>-01/` folder (a second run the
  same day becomes `-02`, then `-03`, …) holding the full production
  database as standard SQL plus every photo in a readable folder per piece
  — original quality, SKBCB certificate scans and the showcase hero
  included, and **every file named after the piece**: the piece's whole
  record as plain text (`<piece>.txt` — names, both stories, condition,
  dimensions) beside its photos (`<piece>-1`, `<piece>-2`, …). The
  item-page **photos ZIP** follows the same naming (`<piece>.zip` with
  `<piece>-1.jpg`, …). Old backups are never overwritten; backups never
  enter git. First production run: 2026-11-04.
- **Every piece's photos can now be downloaded in one click**: a
  "Download photos (ZIP)" button on the cockpit item page delivers all of
  that piece's photos at original quality, named after the piece. Hidden
  while a piece is still a Draft; stays available after a sale.
- **WhatsApp got sharper on both sides**: the public piece page's button
  now pre-writes "Hello! I would like to request this piece: [Name]" with
  the page link (so chats show the photo preview card), and every card in
  the cockpit Catalog gained a **Share** button — WhatsApp opens with the
  message typed and lets the family pick any chat, group, or contact.
  The landing page's general contact button is unchanged.

## 2026-11-01 — Showcase polish week

- **The hero was redesigned live with the Owner**: full-screen photo hero
  with **Side Rays** — animated sun shafts continuing the photo's own
  window-light, leaning toward the cursor — and a **top navbar blended into
  the hero** (transparent, white text; turns solid the moment you scroll or
  on piece pages). The phone keeps its icon bottom bar.
- **The CTA card**: bottom-left corner, white at 5% opacity with white
  text — name, tagline, and "You can contact us at" beside the official
  **WhatsApp icon** in WhatsApp green (text buttons became icons).
- **The Furniture split**: the 39-piece Furniture category became
  **Seating, Tables, Cabinets & Storage, and Decor** — the showcase menu
  now reads like a real shop. Furniture stays available for misc pieces
  and hides while empty.
- **The brand line went bilingual**: optional Indonesian collection name
  and tagline in Settings — ID visitors see them, EN visitors keep the
  originals.
- **Top picks became an accordion gallery** (and grew to six pieces): tall
  panels with white titles — tap one to expand it, tap again to open the
  piece. The earlier 3D carousels were replaced after trying them live.
- **Piece pages got real addresses**: `/piece/bingkai-ukir-besar-mahoni-tua`
  instead of database codes. Old shared links still work — they forward to
  the name address.
- **Portrait photos show whole**: tall pieces (frames, cabinets, mirrors) no
  longer get cropped into a wide frame — the photo shows at its natural
  shape. (24 of the 40 pieces are portrait.)
- **Empty categories hide themselves**: the sidebar, phone bottom bar, and
  landing only show categories that have pieces. A category reappears the
  moment its first piece is Cataloged.
- **Top-5 admin made friendly**: current picks always visible with photos;
  remove any one piece, add one at a time — instead of filling five boxes.
- **Faster loads**: the public pages are served from the edge cache (your
  cockpit changes still appear within seconds), and card images dropped to
  a lighter size.
- Code-review pass: two hard violations and eight structural cleanups fixed;
  the site rendered identically through all of it.
- Docs: spec amendments recorded; this changelog and the roadmap added.

## 2026-10-31 — The Showcase goes live 🎉

- **The shop window opened**: the public landing at `/` — hero image beside
  a yellow CTA card, categories with pieces as alternating editorial cards,
  quiet Family-login footer. Family cockpit moved to `/family`.
- **Bilingual EN·ID**: every label, button, and category in both languages;
  each item carries an optional second-language name and story (English
  readers get the English version, Indonesian readers the main one).
- **Dark mode** for the public pages (light stays the default; the cockpit
  stays light-only).
- **WhatsApp everywhere**: a dedicated number in Settings powers
  "Enquire about this piece" buttons — site-wide and per piece, pre-filled
  with the piece's name. No number set → no buttons shown.
- **The privacy wall**: public pages read only through a single tested seam —
  cost prices, valuations, certificates, and sales can never reach a buyer.
- **Top 5**: the family hand-picks up to five pieces to highlight under the
  hero; sold pieces drop off by themselves.
- **All 40 pieces renamed and storied** in two languages from photo review
  (fixing mislabels — "Hanger" turned out to be a colonial hall stand).
- Naming and design: the feature was grilled with the Owner first (5 rounds),
  recorded as ADR-0004 + spec + 7 tickets.

## 2026-10-28 — The cockpit becomes a dashboard

- Item pages became a **five-tab dossier** (Record / Sale / Marketing /
  Shipping & export / History) instead of a long card stack; the home page
  became a **"what needs my attention today?" ledger** with stage chips.
- Sale log page; marketplaces and forwarders became self-serve in Settings;
  one role only (every family account is an Owner).
- The warm-archive look (serif headings, parchment/brass tones) was styled
  into the cockpit.

## 2026-10-25 — Selling tools and speed

- **Listing-kit export**: download a ready-to-paste kit (text + photos sized
  per marketplace) per listing, or a whole category × marketplace ZIP.
- **Fashion category** added (clothing, bags, textiles).
- **Speed**: functions moved to Singapore beside the database; loading
  skeletons for the daily catalog-to-item tap.

## 2026-10-24 — The cockpit, version one

- **Catalog**: category-specific record templates, phone-camera photos with
  automatic resizing, drafts, search, Catalog vs Inventory views.
- **Valuation**: comparables research, human-decided price ranges.
- **Export law**: the SKBCB gate — 50+ year items cannot be listed
  internationally without the certificate recorded.
- **Shipping & pricing**: forwarder rate tables, insurance, the Price Floor.
- **Listing drafts**: eBay/Etsy/Tokopedia-ready packages with fees and
  floors; activating an international listing enforces the gate.
- **Sales**: record the sale, mark the piece Sold, keep every price forever.
- **Social**: Instagram/Facebook drafts per listing plus a posting log.
- Deployed live; the family started cataloging the real collection.
