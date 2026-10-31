# 07: Dark mode for the Showcase

**What to build:** The dark half of the theme toggle (which tickets 04/06 placed in the
sidebar and bottom bar). A dark palette mapped from the IKEA tokens — the yellow stays
the sole accent (black text on yellow buttons inverts cleanly), surfaces go near-black,
borders lighten — scoped to the **public pages only**: `/family` stays light-only, its
pass-2 design work untouched. Default is light on first visit; the visitor's choice is
remembered. Every text/background pair keeps ≥4.5:1 contrast in both modes, and photos
(in their 8px-rounded cards) carry the dark surfaces. The toggle is the only new UI.

**Blocked by:** 04 (needs the shell), 06 (toggles land together).

**Status:** ready-for-agent

- [ ] Dark palette on public pages; cockpit unaffected (light-only)
- [ ] Toggle in sidebar + mobile bottom bar; choice persisted; first visit is light
- [ ] Text contrast ≥ 4.5:1 in both modes
- [ ] Suite, typecheck, lint, build clean; visual pass in both modes at desktop + phone width
