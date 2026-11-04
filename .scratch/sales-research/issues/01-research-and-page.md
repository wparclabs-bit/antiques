# 01: Sales research — prices, channels, destinations + the cockpit Research page

**Type:** task
**What was built:** The Owner asked for deep research on selling the collection:
(1) Bandung shops/consignment with fees, (2) ranked ways to sell in Indonesia
(online + offline), (3) best destination countries with export feasibility,
(4) Indonesian price ranges per piece, (5) abroad price ranges per piece —
each priced in TWO age scenarios (as-antique vs as-new-build, family still
confirming ages) and TWO price types (dealer-pay vs seller-ask). Grilled over
2 rounds (all 41 pieces, honest-hybrid methodology, IDR/USD split,
good-heirloom condition assumption + adjuster). Five parallel research agents
executed the tracks; findings shipped as the `/family/research` cockpit page
(login-gated — the negotiation playbook stays private) rendering the typed
dataset in `src/lib/research/sales-data.ts`. Desktop nav gained a "Research"
link. 6 data tests; 193/193 suite.

**Blocked by:** None.

**Status:** done

- [x] Five research tracks executed with sources; estimates labeled honestly
- [x] All 40 sellable pieces priced in both scenarios, both markets (sold
      "Jati" excluded)
- [x] Bandung places mapped: deal type (consignment/buyout) + fee + contact
- [x] Channels ranked 1–10; destinations ranked with import friction
- [x] `/family/research` page live (session-gated, `instant = false`), nav
      link added (desktop bar; phone bottom bar untouched)
- [x] Condition-adjuster cheat-sheet included for the family walkthrough
- [x] Suite, typecheck, lint clean; deployed; signed-out visits redirect

## Comments

**2026-11-04 (agent):** Commits `b002424` (page + data + test + nav),
`19e73ab`/`2953cfc` (research md naming fixes). Data tests caught two real
bugs pre-deploy (flat-piece m³ rounding to zero; totals rounding edge).
**Deliberately local-only artifacts:** the full report
`.scratch/research/antiques-sales-strategy-bandung-abroad.md` and an Excel
draft (`.xlsx`, 10 sheets) are NOT committed — the repo is public and these
carry the family's negotiation strategy. The Excel is PARKED: its formulas
were never machine-verified (LibreOffice recalc macro not configured —
"macro not configured properly"; fix = install the Standard/Module1
RecalculateAndSave macro into the LibreOffice profile or configure macro
security, then `xlsx.py recalc`).
**Key findings (for the family):** dealers pay ~40–50% of ask; open sales at
the ASK ranges; USA/NL/Australia are the top destinations (50–100-yr pieces
miss 100-yr antique duty breaks); document-the-story is worth 3–5× abroad;
ship only pieces worth >$500/m³. Owner decision re public piece pages:
**"Ask us" pricing STANDS** (no public prices on `/piece/*`) — revisit only
if the Owner asks again.
