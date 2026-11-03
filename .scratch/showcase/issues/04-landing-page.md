# 04: The Showcase landing page — sidebar, hero, category sections

**What to build:** The shop window itself, replacing ticket 01's placeholder at `/`.
Layout per the grilling decisions:

- **Narrow left sidebar** (aveon-style, "not too wide"): logo wordmark (collection name
  from settings), the eight categories with icons — all always visible, anchor links to
  their sections — the EN·ID toggle, the light/dark toggle, and a WhatsApp button at the
  bottom. On mobile it collapses to an **icon-only bottom bar** (same contents, icons
  only, content full width).
- **Hero**: the settings hero image in a large 8px-rounded media card beside the yellow
  CTA card (collection name, tagline, WhatsApp button) — the IKEA ⅔-media + ⅓-yellow
  signature. Placeholder hero treatment until the family uploads theirs.
- **Category sections**, in category order: alternating editorial cards — photo card and
  text card side by side, sides flip every card — text card carries the name, a one-line
  teaser (first line of the story, trimmed), and "View piece →" linking to the public
  item page. A category with no visible items shows a quiet "Pieces coming soon".
- **Footer**: quiet "Family login" link.

Style: IKEA tokens — yellow `#ffdb00` accent (activates, never decorates), black/white,
8px radius everywhere, two font weights only, zero shadows/gradients. Impeccable rules:
one element wins attention (the hero), no chip-soup, no nested cards, visible focus
states, ≥4.5:1 contrast, `prefers-reduced-motion` respected, cursor:pointer on
clickables. Data comes **only** through the ticket-03 module and the ticket-02 settings
helper — no direct Prisma in any public page.

**Blocked by:** 01, 02, 03.

**Status:** ready-for-human

- [x] Sidebar: wordmark, 8 category anchors, EN·ID + theme toggles, WhatsApp button; icon-only bottom bar on mobile
- [x] Hero: settings image + yellow CTA card with name, tagline, WhatsApp CTA
- [x] Alternating editorial cards per category: name + story teaser + "View piece →"
- [x] "Pieces coming soon" for an empty category
- [x] Footer with quiet "Family login" link
- [x] Public pages import only the ticket-03 module + settings helper; no private field reaches the render output
- [x] Responsive at 375 / 768 / 1024 / 1440; keyboard, focus, contrast checks pass
- [x] Suite, typecheck, lint, build clean; browser pass desktop + phone width

## Comments

**2026-10-31 (agent):** Implemented. Commit `f5b8d79` (with 05–07; the shell interleaves them). Route group `src/app/(showcase)/`: layout = desktop sidebar (wordmark, 8 category anchors with icons, EN·ID + theme toggles, yellow WhatsApp button) collapsing to an **icon-only bottom bar** on phones with the toggles moved to a slim top header (nine items do not fit a thumb bar — documented deviation); hero = family image card + yellow CTA card (name, tagline, WhatsApp); sections in template order with **alternating editorial cards** (picture/name zig-zag, teaser = first story line via the visitor's language), "Pieces coming soon" for empty categories; footer with quiet Family-login. IKEA tokens (yellow `#ffdb00`, ink, 8px radii, flat). Pages render per request (`await connection()` before Prisma — cacheComponents forbids the unstable engine ids in prerender). Data only via the wall + settings helper. Owner-side remaining: visual pass on Vercel, real hero upload, WhatsApp number.

**2026-11-04 (Owner):** Accepted on Vercel — verified on the live site, looks right.
