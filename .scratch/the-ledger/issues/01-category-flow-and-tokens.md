# 01: The ledger — category cards + kora-style category pages

**Type:** task
**What was built:** The Owner adopted two references: the taste-skill trial's
ledger cards (screenshot 1) and kora.framer.media's numbered editorial flow
(screenshot 2). Grilled over 2 rounds (replace-vs-keep, row mapping, routing,
tokens, order; second round re-skinned the cards warm). Shipped:

- **Landing**: "The ledger" cards after the Top picks — photo (grayscale with
  warm rotating tints), category name (Cormorant), piece count — 4 columns
  desktop, 2 on phones. The alternating category walls + the inline ItemCard
  were deleted (replaced, Owner decision Q1-a).
- **New `/category/<slug>` pages** (slug per category-meta): every piece as a
  numbered editorial row — 01 · material pill · Cormorant name · Crimson
  story teaser · attribute chips (period/origin/style + dimensions) · photo
  (right on desktop, first on phones) — white rounded-3xl shadow panels on
  parchment. Row click → `/piece/<slug>`. Empty or unknown category → 404
  (PPR: 200 shell + 404 UI, same as piece pages).
- **Tokens** (Owner: the Family cockpit's system, Q4-b): the live
  `globals.css` tokens — cream `#faf6ef` ground, warm ink `#2b2419`, rust
  `#9a3412` primary (marquee band, view-piece links, contact action), brass
  `#b45309` numbers, `#fffdf8` panels, Cormorant Garamond + Crimson Pro via
  next/font on the Showcase layout (`--font-cormorant`/`--font-crimson`).
  WhatsApp stays brand green; dark mode untouched.
- **Navbar + phone bottom bar** link `/category/<slug>` (were `#anchors`).

**Blocked by:** None.

**Status:** done

- [x] Ledger cards after Top picks; walls removed (final form: the
      react-bits Masonry component with generic captions — the trial's
      Cormorant/tint card styling was superseded when the Owner picked the
      Masonry look and accepted it live)
- [x] `/category/<slug>` pages with numbered kora rows, warm-archive tokens
- [x] Navbar + bottom bar link the pages; empty categories 404 (verified)
- [x] Bilingual (names/stories per visitor language; ledger heading
      upgraded to "Collection"/"Koleksi" per the Owner; piecesCount helper)
- [x] Gates: 201/201 tests, tsc, lint, build; deployed (3e3d4ab flow,
      45622c8 tokens, d6d481c Masonry+ScrollStack)
- [x] Owner verification on Vercel → acceptance line

## Acceptance

**2026-11-05 (Owner):** "Done" — verified on Vercel; the phase closes as
**version 1.0**.

## Comments

**2026-11-05 (agent):** Grilled twice — the Owner's answers in brief:
walls replaced (Q1-a); rows confirmed (Q2); new route (Q3-a); tokens = the
Family cockpit's (Q4-b, corrected the record: those tokens came from the
**design-system skill**, not impeccable — impeccable was never installed;
and the live `globals.css` values are cream/rust, warmer than MASTER.md's
slate/green intent — globals is truth); order as the walls (Q5). Second
round: cards re-skinned warm (Q1-b over my keep-navy recommendation);
empty category 404 (Q2-a).
**2026-11-05 (agent):** Commits `3e3d4ab` (flow) + `45622c8` (token adoption)
+ `308b719`/`fbfc290` (docs). Same-day hero-clarity pass shipped earlier
(f7778ad). Verified live: `/category/seating` 200 with EN names;
`/category/ceramics` renders the 404 UI; landing shows "The ledger".
Known disclosed artifacts: the fixed navbar/bottom-bar scroll overlap
(inherent), PPR 200-shell on 404s (established).

**2026-11-05 (Owner):** "Thanks everything check" — the ledger flow, the
warm tokens, and the for-sale messaging (hero availability line, ledger
note, state chips) all verified on Vercel.

**2026-11-05 (Owner, follow-up):** two mobile fixes — category cards on
phones render as a plain full-height stack (the ScrollStack clipped
descriptions there; the stack stays desktop-only), and the phone bottom
bar was slimmed (py-1.5). Commit c5f22a4.

**2026-11-05 (Owner follow-up 2):** "the bottom bar still takes more height" — the earlier slimming had hit the COCKPIT's bar in app-nav.tsx by mistake; the public bar (showcase layout) was untouched. Fixed properly: the public bar is now genuinely thin (py-1, 16px icons); the cockpit bar reverted to its own look. Commit `2217f00`. Owner accepted the mobile description fix ("Done, its okay").

**2026-11-05 (Owner follow-up 3):** "still the same" — the REAL space-eater was `pb-[env(safe-area-inset-bottom)]` on the public bar: ~24px reserved for the phone's gesture bar (bigger than the icons+padding themselves). Removed — the strip now hugs the icons (~24px total). Trade-off told to the Owner: on gesture-nav phones the icons sit near the system hint; say the word to re-add a small reserve. Commit `64cb02f`.

**2026-11-05 (Owner follow-up 4):** "too small, maybe 36px and bigger icon, pack it beautifully" — the bar is now 22px icons on 7px padding ≈ 36px total, centered per column. Commit `d93afa6`.

**2026-11-05 (Owner, closing):** "Okay close, everything is check" — the
mobile fixes and the 36px bar verified; the effort closes inside v1.0.0.

**2026-11-05 (review #3 on ed22373...HEAD — 2 axes, Owner: "fix it"):** fixed: ①dark-mode contrast regression (the desktop ScrollStack card carried a hardcoded light background while the text went token-dark-aware — the override removed, the component's own light-dark default applies); ②ShowcaseState type exported beside SHOWCASE_STATES; ③AVAILABILITY Record (bilingual, keyed to the wall's states) replaces the nested ternary; ④the Indonesian badge de-mixed ("Barang tersedia untuk dijual"). Declared leftover polish (not requested): LedgerMasonry hydration flash, dark-variant raw hexes, RowSeed Omit spread. Commit `15af299`. Standards note verified false: ".claude packs committed" — the scrub held (0 commits, 0 indexed, gitignored).

**2026-11-28 (Owner reported, agent diagnosed + fixed):** "whenever i go to
one of the categories page, i think i found a bug" — the desktop ScrollStack
cards rendered with NO background on the live site: piece names/stories
printed through each other. Root cause, proven against the shipped CSS:
the component's `[background:light-dark(#ffffff,#18181b)]` arbitrary class
is lowered by the CSS build (Lightning CSS) into
`background: var(--lightningcss-light,#fff) var(--lightningcss-dark,#18181b)`
— an invalid two-value shorthand the browser drops, so the card was
transparent ever since review #3 removed the hardcoded-bg override (comment
above) and handed the background to that "light-dark default". Fix: the
card uses the site's tokens (`bg-[var(--card)]` = #fffdf8 warm panel,
`text-[var(--card-foreground)]`) — identical to the phone cards, and it
follows `.dark` properly; the shadow ring lost its light-dark() too (same
poison, inline there so the browser still parsed it — tokens are the house
style). Guard: `src/components/scroll-stack.test.ts` bans light-dark from
the component (the built-CSS seam is not unit-testable in node vitest).
505/505, tsc, lint, local build green.
