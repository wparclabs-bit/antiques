# 06: Bilingual EN·ID + the optional second-language story

**What to build:** Two halves, one ticket. (1) **UI translation**: an EN/ID dictionary
covering every Showcase string — category names, buttons, toggles, the "Pieces coming
soon" empty state, footer, page metadata — with the toggle in the sidebar (and mobile
bottom bar), defaulting to English and remembering the visitor's choice. No locale
routing; a simple persisted toggle keeps the URL space clean. (2) **The story**: the Item
gains an optional second-language story field (`provenanceAlt`) — a Prisma migration
(Prisma pinned at 7.10.1; run `npx prisma generate` after the schema change) — surfaced
as an extra field on the cockpit's item edit form, and rendered on the public card teaser
and item page in the visitor's language, **falling back to whichever story exists** when
only one has been written. The family fills the second language when they feel like it;
the page never blocks on it.

**Blocked by:** 04, 05 (translates the pages that exist).

**Status:** ready-for-agent

- [ ] Every Showcase UI string exists in EN + ID; toggle persists, default EN
- [ ] Item carries the optional second story; cockpit edit form exposes it
- [ ] Public teaser + item page show the story in the chosen language, falling back gracefully
- [ ] Migration applied, Prisma client regenerated; suite, typecheck, lint, build clean
