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

## Shipped after v1.0.0

### Security hardening + audit follow-ups (planned 2026-11-06, shipped before Phase 2)

- The Cloudflare security-audit run-1 findings fixed where they were ours
  (the export-gate third seam, the unpinned npx hook emptied from
  `.claude`, gitignore hardening) — commit `6a63b82`. Then the six approved
  hardening batches A–F from the local `Security-Hardening.md`: the
  `scrypt2` password format with transparent upgrade-on-login, sign-in
  lockout (5 tries → 15 min), security response headers, input caps &
  currency/date consistency, the catalog completeness lock (the one
  flagged behavior change), export/photo resilience, and backup/local
  hygiene (pgpass file, 0600 modes, loopback DB).
- Owner-side audit leads stay in the checklist below.

### Phase 2 — Observability & CI

- Structured single-line JSON logging with redaction, request IDs from the
  edge (`X-Request-Id`), Sentry errors-only (env-gated), GitHub Actions
  (`verify.yml` + `security.yml`, incl. the Prisma migration-diff gate),
  and the backup report channel (`/api/cron/backup-report`, last 14 kept).

### Phase 3 + Phase 4 — the REST API (`/api/v1`, ADR-0005)

- Phase 3: the read-only slice (keyset cursors, finance stripping).
  Phase 4: 21 write endpoints riding the cockpit's own use-case layer
  (Idempotency-Key, per-kind rate limits, If-Match, audit rows naming the
  token). RUNBOOK §8 documents the dealer-trip PowerShell flow. Owner
  tested against production and accepted all four tickets (2026-11-17).

### Tools & fixes (2026-11-16 → today)

- `npm run export-flat` (2026-11-16): flattens the newest backup into one
  folder named after each piece's Indonesian title.
- The see-through category cards fixed (2026-11-28): the CSS build mangled
  the ScrollStack cards' background into an invalid declaration, so the
  cards shipped transparent; they now use the warm `--card` token.
  Regression guard added.
- Cockpit form targets fixed (2026-11-28): the item page's shipping
  filter and the dashboard search posted to dead/public routes (404, or a
  drop onto the public landing); both stay under `/family` now. A
  source-level guard walks every cockpit form action.

## Awaiting the Owner

- **Tagline**: the unset-tagline-shows-nothing behavior shipped (roadmap
  polish); the stored default line clears in Settings → Showcase whenever
  the family wants it gone.
- **Fill in over time**: English names & stories per piece, real family
  history for pieces that have it, the empty categories (Ceramics, Books,
  Watch, Pen, Fashion, Other — they reappear on first cataloged piece).
- **Security-audit checklist**: the Cloudinary console / incognito check
  of a certificate-scan URL (the last open run-1 lead) and a first restore
  drill per RUNBOOK §7.
- **Visual check**: `/family/research` with a family login.

## Parked (spec-review findings, Owner said "spec later")

- Gallery is click-to-swap; ticket 05's wording said "swipeable".

*(Resolved: the enquire-copy deviation — replaced by the Owner's request
wording in the data-out effort. The bottom-bar deviation dissolved — the
Owner asked the icon-only category bar back (2026-11-01) and the ledger
phase links it to the category pages.)*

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
  + labeled WhatsApp pill). Owner accepted (2026-11-05 "Okay close,
  everything is check"; the 2026-11-28 card fix re-verified on Vercel).

### taste-skill trial (2026-11-05, outside the repo)

- The Owner's "can we run this" for github.com/leonxlnx/taste-skill was run
  as a controlled trial (Option C): installed user-level, a standalone page
  built at `C:\Users\user\taste-trial\` — Owner's verdict: **not their
  taste**. The skill's inspect/lint measurement tooling stays useful (it
  produced the landing's before/after measurements); its art directions are
  retired for this repo.

## Next milestone

- **None scheduled.** Phase 4 (the API write surface) closed Owner-accepted
  2026-11-17; the 2026-11-28 pass closed the two known cockpit form bugs and
  the see-through cards. The parking lot below waits for the Owner's word;
  each feature candidate starts with a grill session.

## Idea parking lot (ungrilled)

- Fully user-defined category schemas; more fixed categories on request.
- Marketplace auto-publishing via APIs (ADR-0001 boundary decision needed).
- Offsite backup copy: **PARKED mid-setup (2026-11-28)** — `age` + `rclone`
  installed, keypair minted (private key still needs stashing by the Owner!),
  but the Google OAuth step failed: rclone's shared client_id is rejected
  ("Error 401: invalid_client — Client missing a project id"). Known fix,
  unpursued by Owner decision: create an own Google Cloud OAuth client
  (Cloud Console → new project → enable Drive API → OAuth consent screen
  (External, add own email as test user) → Desktop-app client id/secret →
  `rclone config` with those instead of the built-in client). Age keypair:
  public `age1tu9gy4jl2gvph6zu9rqtdlschwqcqhqnmejrewydygqwh5guugmq85w9w8`;
  private was generated at `C:\Users\user\age-key.txt` — stash + delete.
- Deferred-with-triggers (from the hardening plan): full CSP (nonce
  project), listItems pagination (collection is 41; trigger ≈500),
  session-revocation UI, old-slug redirects.
