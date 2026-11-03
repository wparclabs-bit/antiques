# 08: The family's Top 5 — the highlight strip

**What to build:** The family hand-picks up to five pieces to highlight at the top of the
public Showcase, under the hero, in the order buyers should see them. Admin lives in the
Settings page as a "Showcase top 5" card: five dropdowns (1st–5th), each empty or a
public-visible item; duplicates refused; removed ranks cleared; fewer than five is fine.
Publicly: a compact photo+name strip ("Top picks" / "Pilihan utama") hidden entirely until
the first pick. Sold or drafted pieces drop off the strip by themselves.

**Blocked by:** 03, 04 (the wall and the landing it sits in).

**Status:** ready-for-human

- [x] `Item.topRank` (1–5, null = not highlighted), migration applied to dev/test and Neon
- [x] The wall exposes `topRank` and `listTopShowcaseItems()` (states respected — hidden states never strip)
- [x] Settings "Showcase top 5" card: five dropdowns + save; duplicates/hidden items refused; clear-then-set in one transaction
- [x] Landing strip under the hero, rank order, hidden until the first pick
- [x] 5 seam tests; suite green (156); typecheck/lint/build clean
- [x] Owner picks the five on Vercel and eyeballs the strip (light + dark, phone + desktop)

## Comments

**2026-10-31 (agent):** Implemented, commit `1d8f564`, deployed. Neon migration
`20261031155420_item_top_rank` — first two `db:deploy` attempts timed out on Prisma's
migration advisory lock held by a stale **pgbouncer** server session; diagnosed via
pg_locks/pg_stat_activity, terminated the holder, third attempt applied cleanly.
(New gotcha for [[antiques-stack-gotchas]].) Owner's next step: pick five in
`/family/settings` → "Showcase top 5".

**2026-11-04 (Owner):** Accepted on Vercel — top picks strip verified on the live site
(light + dark, phone + desktop), looks right.
