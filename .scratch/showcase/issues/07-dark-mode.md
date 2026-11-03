# 07: Dark mode for the Showcase

**What to build:** The dark half of the theme toggle (which tickets 04/06 placed in the
sidebar and bottom bar). A dark palette mapped from the IKEA tokens — the yellow stays
the sole accent (black text on yellow buttons inverts cleanly), surfaces go near-black,
borders lighten — scoped to the **public pages only**: `/family` stays light-only, its
pass-2 design work untouched. Default is light on first visit; the visitor's choice is
remembered. Every text/background pair keeps ≥4.5:1 contrast in both modes, and photos
(in their 8px-rounded cards) carry the dark surfaces. The toggle is the only new UI.

**Blocked by:** 04 (needs the shell), 06 (toggles land together).

**Status:** ready-for-human

- [x] Dark palette on public pages; cockpit unaffected (light-only)
- [x] Toggle in sidebar + mobile bottom bar; choice persisted; first visit is light
- [x] Text contrast ≥ 4.5:1 in both modes
- [x] Suite, typecheck, lint, build clean; visual pass in both modes at desktop + phone width

## Comments

**2026-10-31 (agent):** Implemented. Commit `f5b8d79`. Class-based dark (the repo's Tailwind 4 `@custom-variant` already existed) toggled on `<html>` — the cockpit uses no `dark:` utilities, so it stays light-only by construction. Pre-paint init script in the showcase layout (no flash); choice persisted in localStorage; first visit light. The toggle state reads the DOM via `useSyncExternalStore` (the lint rule rejects mount-time setState). Dark surfaces `#131311`, borders `white/15`, yellow stays the sole accent; faint grays bumped to ≥4.5:1 (55% ink on white ≈ 5.4:1). Owner visual pass pending.

**2026-11-04 (Owner):** Accepted on Vercel — verified on the live site in both modes, looks right.
