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
