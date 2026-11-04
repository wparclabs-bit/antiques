# Public Showcase landing page; the cockpit moves to /family

The family wants buyers to see the collection without logins or marketplaces in the way,
but ADR-0001 keeps this app a seller's cockpit — no buyer accounts, no transactions. So
the app has two faces: the **Showcase** — a public, read-only landing page at `/` showing
the collection by category, with an "Enquire" WhatsApp deep link per Item — and the
**cockpit**, which moves wholesale under `/family/*` behind the existing login. The rule
that keeps the wall honest: everything outside `/family` is public and must contain only
public-safe data (no cost basis, valuations, comparables, or certificate scans).

## Considered Options

- **Separate showcase website** — rejected: a second codebase, deploy, and photo pipeline
  to keep in sync, for a family maintaining one project.
- **Public `/showcase` path, dashboard stays at `/`** — rejected: the public face deserves
  the front door, and keeping cockpit routes at the root makes public pages and private
  pages siblings in every URL, muddying the privacy rule.
- **Showcase at `/`, cockpit under `/family`** (chosen) — one deploy, one photo pipeline;
  the route prefix makes public vs. family mechanically visible in every address.

## Consequences

- All cockpit routes move (`/items` → `/family/items`, and so on); old bookmarks break —
  acceptable for a handful of family users who navigate in-app.
- The Showcase adopts the public design language (IKEA-style: flat, high-contrast,
  product-led); the cockpit keeps the design-system Master file (scholarly mahogany).
  Two faces, two styles — deliberate, not drift.
- Every new route must be placed deliberately: anything outside `/family` is public the
  moment it ships.
- The Item states hidden from the Showcase (Draft, Sold, Shipped) stay hidden as data;
  the Showcase renders only public-safe fields per Item.

## Amendment — 2026-11-05: the ledger borrows the archive's tokens

The Owner extended the public design language: the landing's ledger cards
and the new `/category/<slug>` pages are set in the **cockpit's warm-archive
tokens** (cream `#faf6ef`, warm ink `#2b2419`, rust `#9a3412`, brass `#b45309`,
Cormorant Garamond + Crimson Pro — per `design-system/antiques/MASTER.md` and
the live `globals.css` tokens, which the cockpit drifted to from this ADR's
original slate/green intent). The hero, Top picks and contact keep the
existing look; WhatsApp stays brand green; dark mode is untouched. Two
faces still, but the boundary moved: the ledger/category pages are the
warm archive's voice on the public side — deliberate, not drift.
