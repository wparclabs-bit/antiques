# Antiques

A seller's cockpit for an Indonesian family's inherited antiques: catalog the collection,
research what things are worth, publish listings to external marketplaces, and manage
international shipping. Buyers never transact here — the public Showcase shows the
collection, and buying happens on the Marketplaces or off-app.

## Language

**Item**:
A single physical antique owned by the family and recorded in the app. Every Item is
unique — there is no stock quantity.
_Avoid_: product, stock, asset

**Showcase**:
The public, read-only window onto the Catalog: the family's Items presented to buyers with
photos, story, and condition. Buyers view it freely but never log in, never transact, and
never have accounts here — they reach the family off-app (WhatsApp).
_Avoid_: store, shop, storefront, gallery

**Marketplace**:
An external sales channel the family sells through (e.g. eBay, Etsy, Catawiki). Buyers
transact there, never in this app.
_Avoid_: our store, shop, platform

**Listing**:
An offer to sell one Item on one Marketplace at a set price. One Item can have many
Listings over its life; a Listing is not the Item itself.
_Avoid_: ad, post, product

**Owner**:
A family login. Every account is an Owner with full rights — sees cost prices,
records sales, manages settings, invites family members. There are no other
roles (ADR-0003: the restricted Cataloger role was removed at the Owner's
decision).
_Avoid_: admin, user, member

**Sale Log**:
The app's list of every recorded Sale, newest first — the family's compounding
price database made visible in one place. It is a view over Sale records, not
a separate record.
_Avoid_: order history, transactions

**Comparables (Comps)**:
Recorded evidence of sold prices for items similar to an Item — the basis of a Valuation.
_Avoid_: market data, references

**Valuation**:
A price range for an Item, decided by a human, derived from its Comparables. Never an
automatic output.
_Avoid_: auto-price, estimate

**Export Clearance (SKBCB)**:
The Surat Keterangan Bukan Cagar Budaya — a certificate from the provincial BPCB/BPK
office proving an Item is not cultural property. Required before a 50+ year Item can be
Listed internationally. It is not a permit; it is proof the permit is not needed.
_Avoid_: export permit, customs papers

**Listing Draft**:
A marketplace-ready package (title, description, photos, price) generated for one
Marketplace, meant to be copy-pasted into that marketplace's own listing form.
_Avoid_: template, content

**Social Draft**:
A platform-ready post for one social network (Instagram caption with hashtags,
Instagram story text, or Facebook post) generated from one Listing — the Item's
record and that Listing's offer assembled into copy-pasteable text. Social media
is marketing only: it points buyers at the Marketplace listing; nothing is sold
and nothing is auto-posted from here.
_Avoid_: content, campaign

**Posting Log**:
The record of where and when each Item was posted on social media — the
platform, the date, and the live post's link or notes. It keeps the family's
marketing effort visible so the same Item is never posted twice by accident.
_Avoid_: schedule, social media history

**Sale**:
The recorded outcome of selling an Item: the actual price and currency, the
Marketplace it sold through, and the date. Recording it is an Owner-only act and is
what marks the Item Sold. The Sale stays with the Item in the Catalog forever, so the
family's own sold prices compound with every sale.
_Avoid_: order, transaction, payment

**Price Floor**:
The suggested minimum Listing price for an Item: cost basis + shipping +
insurance + marketplace fees + the Owner's margin.
_Avoid_: break-even, minimum price

**Backup**:
The family's safety copy at home, produced by the `npm run backup` command on
the Owner's PC. A `backups/<date>-01/` folder (a second run the same day
becomes `-02`, then `-03`, …) holding the production database as standard SQL
plus a readable folder per piece, where every file is named after the piece:
its photos at original quality (`<piece>-1`, `<piece>-2`, …) and its text
record (`<piece>.txt` — names in both languages, story, condition,
dimensions). Backups are never overwritten by later runs and never enter git.
The live site is untouched — a Backup is a copy, not a move.
_Avoid_: export (that word is the marketplace Listing-kit ZIP), download, sync

**Flat Export**:
A share-friendly flattening of the newest Backup, produced by
`npm run export-flat`: one `exports/flat-<date-NN>/` folder where every
photo and text record is renamed after the piece's **Indonesian title**
(the first line of its `.txt` record) instead of living in per-piece
subfolders. Read-only over the backup; never touches git or the live site.
_Avoid_: backup (the flat folder is derived from one; originals stay in
`backups/`), export (that word is the marketplace Listing-kit ZIP)

**API Token**:
A family-minted key (Settings → API access) that lets a script call the
REST API (`/api/v1`) as a full-rights actor. Scopes are the door keys,
ticked at mint; the plaintext is shown once and only its SHA-256 hash is
stored; a token is revoked instantly and every write it makes is audited
under the token's name.
_Avoid_: password, login, session

**Idempotency Key**:
An optional header on unsafe REST writes (`Idempotency-Key`). The same key
with the same body replays the stored answer instead of doing the work
twice; the same key with a different body is refused. Made for flaky
networks: a retry replays, it never duplicates.
_Avoid_: nonce, request id

**Audit Log**:
The `AuditEvent` record written inside every cockpit and API write: what
changed, when, and who did it — a **User** actor for form saves, a token
actor (by name) for scripted writes. The family's answer to "who moved this
price?"
_Avoid_: history (that word is the Item's LifecycleEvent trail), activity feed

## Categories

The Item categories, each defining the attribute fields its Items carry:

- **Furniture** — kept for genuinely miscellaneous furniture; currently empty, and the Showcase hides empty categories until a piece lands in them.
- **Seating** — chairs, sofas, benches.
- **Tables** — coffee, dining, side, and corner tables.
- **Cabinets & Storage** — display cabinets, wall cabinets, chests.
- **Decor** — wall carvings, frames, mirrors, clocks, vases, lintels, room dividers, and other ornamental pieces.
- **Ceramics & Porcelain**
- **Art & Paintings**
- **Books**
- **Watch**
- **Pen**
- **Fashion** — clothing, bags, and textiles (kebaya, batik, dresses, handbags); its template carries type, material, designer, size, era, and flat measurements.
- **Other** — anything outside the main categories; records what the piece is in its own words plus the shared attributes. More fixed categories can be added later; fully user-defined schemas are a separate future feature.

## Lifecycle

**Catalog**: every Item ever recorded, including sold ones — the archive and the long-term
price database. _Avoid_: database, records

**Inventory**: the Items the family currently owns — Catalog minus sold Items.
_Avoid_: stock

Item states, in order: **Draft** (being entered) → **Cataloged** (complete record) →
**Listed** (offered on a Marketplace; internationally blocked without Export Clearance) →
**Reserved** (verbally committed) → **Sold** (the Sale is recorded) → **Shipped**. Sold
Items stay in the Catalog forever. Every state an Item enters is kept as its lifecycle
history, shown on the Item with the Sale record.
