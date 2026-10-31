# 03: The public data wall — the privacy ticket

**What to build:** The one seam every public page is allowed to read. A dedicated module
(under `src/lib/showcase/`) that queries Items where `state` is `CATALOGED`, `LISTED`, or
`RESERVED` and returns **only** the public-safe payload: id, name, category, state,
photos (Cloudinary display URLs in position order), provenance, conditionNotes, and
attributes — plus a category-grouped shape for the landing sections. It must be
impossible to reach anything else through it: no `costBasisIdr`, no SKBCB number/scan,
no Valuations, no Comparables, no Listings, no Sales, no lifecycle events. A loud comment
on the module states the ADR-0004 rule: **public pages import this (and the settings
helper) — never Prisma directly.** Test-first: the tests are the wall.

**Blocked by:** None (pure lib work; can run parallel to 01).

**Status:** ready-for-agent

- [ ] Public query returns only Cataloged/Listed/Reserved items with the public-safe field list, photos in position order
- [ ] Tests prove cost basis, SKBCB, valuation, comparable, listing, and sale data cannot appear in any payload
- [ ] Tests prove Draft/Sold/Shipped items are absent and Reserved items present
- [ ] The ADR-0004 rule is stated in a comment on the module
- [ ] Suite, typecheck, lint, build clean
