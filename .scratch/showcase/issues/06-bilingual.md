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

**Status:** ready-for-human

- [x] Every Showcase UI string exists in EN + ID; toggle persists, default EN
- [x] Item carries the optional second story; cockpit edit form exposes it
- [x] Public teaser + item page show the story in the chosen language, falling back gracefully
- [x] Migration applied, Prisma client regenerated; suite, typecheck, lint, build clean

## Comments

**2026-10-31 (agent):** Implemented. Commit `f5b8d79`. Migration `20261031150824_item_second_story` adds `Item.provenanceAlt`; create/update/validation/ItemDetail/ItemFormInitialValues all carry it; the item form gains the optional second-story textarea with an explanatory note. Language = `showcase_lang` cookie (server action `setShowcaseLanguage`; server-rendered strings, no locale routing, default EN, remembered a year). Dictionary in `src/lib/showcase/i18n.ts` (UI strings + the eight category labels in EN/ID + pre-filled enquire messages). `storyFor(lang, item)`: ID readers get `provenanceAlt` when it exists, everyone falls back to the main story — the page never blocks on the second story.

**2026-11-04 (Owner):** Accepted on Vercel — verified on the live site, looks right.
