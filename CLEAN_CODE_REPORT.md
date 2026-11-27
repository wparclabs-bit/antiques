# Clean Code Report — Antiques

**Tool:** vibecop v0.4.3 (`npx vibecop init` + `npx vibecop scan . --format json --max-findings 500`)
**Scope:** 133 files scanned (all `src/**`, `prisma/**`, root scripts). Raw results: [`vibecop-results.json`](vibecop-results.json).
**Rule of this report:** every number below is taken verbatim from the scan output. Every triage verdict (real issue / false positive / N/A) is backed by reading the flagged code.

## 1. Executive Summary

| Metric | Value |
| --- | --- |
| Total findings | **185** |
| Errors | **21** |
| Warnings | **122** |
| Info | **42** |
| Files flagged | 50 of 133 |
| Files clean | 83 of 133 (62%) |
| Findings in generated code (`src/generated/prisma/**`) | 38 — **excluded from remediation; do not edit** |
| Findings in test suites (`*.test.ts`) | 9 files (incl. all `assertion-roulette`, `conditional-test-logic`, `over-mocking`, `no-error-path-test`) |
| Error-level findings that are **false positives** | 5 of 21 (4 × `unsafe-shell-exec`, 1 × `insecure-defaults`) — see §3 |
| **Genuine error-level findings** | **16, all `god-function`** |

**Overall health:** no correctness bugs, no security findings that survive verification (§3), no leaking secrets. The debt is concentrated and structural: **47 oversized functions** (worst cyclomatic complexity 45) in animation components, one 1,153-line dossier page, and a cluster of unchecked `updateMany`/`deleteMany` results in Server Actions.

## 2. Findings by Detector (triaged)

| Detector | Count | Severity mix | Triage |
| --- | --- | --- | --- |
| `god-function` | 47 | 16 E / 31 W | **Real.** Primary remediation target (§4, §5). |
| `unchecked-db-result` | 38 | all W | **Mostly N/A for Prisma** — write failures throw, nothing is silently dropped. The reviewable subset: `updateMany`/`deleteMany` return *counts* that some business flows should assert on. Locations: `shipping/actions.ts` (9), `catalog/actions.ts` (6), `social/actions.ts` (5), `showcase/actions.ts` (4), `valuation/actions.ts` (3), `auth/session.ts` (3), `lifecycle/actions.ts` (2), `listings/actions.ts` (2), others (4). |
| `excessive-any` | 27 | all W | **All in generated code + tests** — zero in project source (verified by filter). No action beyond excluding `src/generated/`. |
| `unbounded-query` | 24 | W | **Real but scale-appropriate** (40 items today). 20 non-test sites; the one with genuine growth exposure: `catalog/actions.ts:227` (`nextSlug` loads **every slug in the catalog** to mint one new slug) → fix in §5-adjacent roadmap. The rest are intentionally complete reads of naturally small tables (forwarder rates, marketplaces, platforms) or the search-backed catalog. |
| `conditional-test-logic` | 11 | W | Test-hygiene only (`if` branches inside test bodies). Low priority. |
| `excessive-comment-ratio` | 9 | I | **By design.** 7 of 9 are generated files; the project deliberately documents decisions in comments. Ignore. |
| `assertion-roulette` | 9 | W | Test-hygiene only (multiple assertions per test). Low priority. |
| `n-plus-one-query` | 11 | W | 3 non-test: `showcase/actions.ts:173` (Top-5 validation loop, **max 5 iterations** — correct but refactorable to one `findMany`), `shipping/seed.ts:161,168` (seed-time only). 8 in tests. Low priority. |
| `unsafe-shell-exec` | 4 | 4 E | **False positives** — `RegExp.prototype.exec()`, not shell exec (§3). |
| `double-type-assertion` | 3 | W | All in `src/generated/prisma/internal/class.ts`. Excluded. |
| `debug-console-in-prod` | 2 | W | `prisma/seed.ts:37` (seed-time log — acceptable) and `scripts-dump-photos.ts:34` (**untracked dev utility** — delete or move out of `src` scope). |
| `god-component` | 2 | W | `src/app/family/items/[id]/page.tsx` (1,153 lines, 26 imports) and `src/components/AccordionGallery.tsx` (303 lines, 13 hooks). Real. |
| `no-error-path-test` | 2 | W | Test-hygiene. |
| `dangerous-inner-html` | 1 | W | **Accepted pattern** — `(showcase)/layout.tsx:38` injects the static, developer-authored `themeInitScript` constant (theme pre-paint). No user input reaches it. |
| `insecure-defaults` | 1 | E | **False positive** (§3). |
| `over-mocking` | 1 | W | Test-hygiene. |

## 3. False-Positive Register (verified against source — do not "fix")

| Finding | Evidence | Verdict |
| --- | --- | --- |
| `SideRays.tsx:201,206` + `kit.test.ts:127,196` — "unsafe-shell-exec … risk of shell injection" | The flagged calls are `parseColor`'s regex matching in `SideRays.tsx:200-207` (`/^#?([0-9a-f]{3}\|[0-9a-f]{6}$/i.exec(text)`) and path matching in the kit tests — `RegExp.prototype.exec`, not `child_process.exec`. No `child_process` import exists anywhere in `src/`. | Detector conflates `.exec(` member calls. **Suppress/reclassify.** |
| `auth/actions.ts:20` — "Hardcoded credential in `DUMMY_PASSWORD_HASH`" | The constant is a fake scrypt hash compared against on the unknown-email path solely to equalize timing (`signIn`), documented in-code. It authenticates nothing and matches no account. | **Not a credential.** Keep; optionally rename to `TIMING_EQUALIZER_HASH` to stop future tools flagging it. |
| `(showcase)/layout.tsx:38` — "dangerouslySetInnerHTML can lead to XSS" | Injects `themeInitScript`, a compile-time constant defined in the theme module; no interpolation of user/DB data. | **Accepted pattern** (required for pre-paint theme flash prevention). |

## 4. Error-Level Findings by File (complete, 21)

| File:Line | Detector | Detail |
| --- | --- | --- |
| `src/components/AccordionGallery.tsx:43` | god-function | `AccordionGallery` — 258 lines, **CC 45** |
| `src/components/SideRays.tsx:261` | god-function | `SideRays` — 265 lines, **CC 43** |
| `src/components/SideRays.tsx:378` | god-function | `frame` — 54 lines, CC 21 |
| `src/app/family/page.tsx:56` | god-function | `HomePage` — 205 lines, CC 25 |
| `src/lib/catalog/validation.ts:25` | god-function | `validateItemForm` — 77 lines, CC 23 |
| `src/lib/listings/floors.ts:51` | god-function | `listingFloor` — 136 lines, CC 21 |
| `src/app/family/items/[id]/page.tsx:60` | god-function | `ItemPage` — 175 lines, CC 13 |
| `src/app/family/items/[id]/page.tsx:341` | god-function | `RecordSection` — 128 lines, CC 10 |
| `src/app/family/items/[id]/page.tsx:473` | god-function | `SaleSection` — 161 lines, CC 11 |
| `src/app/family/items/[id]/listings-card.tsx:37` | god-function | `ListingsCard` — 195 lines, CC 12 |
| `src/app/family/items/item-form.tsx:112` | god-function | `ItemForm` — 183 lines, CC 9 |
| `src/app/family/items/[id]/lifecycle-forms.tsx:97` | god-function | `RecordSaleForm` — 112 lines, CC 6 |
| `src/app/family/settings/page.tsx:39` | god-function | `SettingsPage` — 216 lines, CC 5 (flagged on length) |
| `src/app/family/settings/showcase-forms.tsx:184` | god-function | `ShowcaseTopItemsForm` — 101 lines, CC 7 |
| `src/app/(showcase)/page.tsx:38` | god-function | `ShowcaseLanding` — 117 lines, CC 4 (flagged on length) |
| `src/lib/listings/actions.ts:206` | god-function | `getListings` — 113 lines, CC 7 |
| `src/components/SideRays.tsx:201,206` | unsafe-shell-exec | FP (§3) |
| `src/lib/export/kit.test.ts:127,196` | unsafe-shell-exec | FP (§3) |
| `src/lib/auth/actions.ts:20` | insecure-defaults | FP (§3) |

Note the detector fires on *either* length or complexity — `SettingsPage` (CC 5) and `ShowcaseLanding` (CC 4) are flagged for length only.

## 5. Top-5 Remediations (copy-pasteable)

### #1 — `validateItemForm`, CC 23, `src/lib/catalog/validation.ts:25`

The complexity is three field-type branches × required/error plumbing inlined in one loop. Extract the per-field parse; the loop collapses to orchestration and each branch becomes unit-testable in isolation.

```ts
// One template field's form value → typed value or field error.
// Extracted from validateItemForm; behavior identical.
function parseAttribute(
  field: CategoryField,
  raw: string
): { value: string | number } | { error: string } {
  if (field.type === "number") {
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
      return { error: "Enter a number greater than zero." };
    }
    return { value };
  }
  if (field.type === "select") {
    if (field.options && !field.options.includes(raw)) {
      return { error: "Choose a value from the list." };
    }
    return { value: raw };
  }
  if (raw.length > MAX_TEXT_LENGTH) {
    return { error: `Keep ${field.label} under 500 characters.` };
  }
  return { value: raw };
}
```

And inside `validateItemForm`, replace lines 46–70 with:

```ts
    for (const field of templateFor(category as ItemCategory).fields) {
      const raw = String(formData.get(`attr.${field.key}`) ?? "").trim();
      if (!raw) continue;
      const parsed = parseAttribute(field, raw);
      if ("error" in parsed) fieldErrors[field.key] = parsed.error;
      else attributes[field.key] = parsed.value;
    }
```

Safety net: existing suites in `catalog/actions.test.ts` already cover "bad data rejected, gaps allowed" — they must stay green unchanged.

### #2 — `listingFloor`, CC 21, `src/lib/listings/floors.ts:51`

Financial math with the highest blast radius in the app. Extract the two entangled concerns: the insurance declared-value conversion, and the best-eligible-forwarder scan.

```ts
// Declared value in IDR for insurance pricing, or null when no honest
// conversion exists (the single FX rate converts only one currency).
function declaredValueIdr(input: {
  price: number;
  currency: string;
  fxCurrency: string;
  fxIdrPerUnit: number;
}): number | null {
  if (input.currency === "IDR") return Math.round(input.price);
  if (input.currency === input.fxCurrency)
    return Math.round(input.price * input.fxIdrPerUnit);
  return null;
}
```

```ts
// The cheapest eligible forwarder's complete floor, or null when none can
// quote the piece. Keeps the quote/insurance/floor composition in one place.
function bestForwarderFloor(args: {
  costBasisIdr: number;
  marginPercent: number;
  feePercent: number;
  fxIdrPerUnit: number;
  measurements: Measurements;
  rates: FloorRateCard[];
  declaredValueIdr: number | null;
}): { floor: ListingFloor; forwarder: string } | null {
  let best: { floor: ListingFloor; forwarder: string } | null = null;
  for (const rate of args.rates) {
    const quote = quoteShipping(
      {
        basis: rate.basis,
        rateIdr: rate.rateIdr,
        maxKgPerPiece: rate.maxKgPerPiece,
        volumetricDivisor: rate.volumetricDivisor,
      },
      args.measurements
    );
    if (!quote.eligible || quote.shippingIdr === null) continue;
    const insuranceIdr = quoteInsurance(
      {
        insurancePercent: rate.insurancePercent,
        insuranceMinimumIdr: rate.insuranceMinimumIdr,
      },
      args.declaredValueIdr
    );
    const f = computePriceFloor({
      costBasisIdr: args.costBasisIdr,
      shippingIdr: quote.shippingIdr,
      insuranceIdr: insuranceIdr ?? 0,
      marginPercent: args.marginPercent,
      feePercent: args.feePercent,
      fxIdrPerUnit: args.fxIdrPerUnit,
    });
    if (best === null || f.floorIdr < best.floor.floorIdr) {
      best = {
        forwarder: rate.forwarder,
        floor: {
          floorPrice: f.floorPrice,
          floorIdr: f.floorIdr,
          includesShipping: true,
          viaForwarder: rate.forwarder,
        },
      };
    }
  }
  return best;
}
```

`listingFloor` then reduces to: cost-basis guard → `declaredValueIdr` + FX note → `bestForwarderFloor` → assemble result/note. `floors` has no test file of its own — add one for the two extracted functions before touching the orchestrator (pure functions; trivial to test).

### #3 — `HomePage`, CC 25, `src/app/family/page.tsx:56`

A server component doing three jobs: URL parsing, three parallel data fetches, and rendering the Ledger + Catalog. Extract the parsing and the sections; the fetch trio stays.

```ts
// Typed view of the search params the Ledger/Catalog reacts to.
type CatalogView = {
  q: string;
  category?: string;
  state?: string;
  view: "catalog" | "inventory";
};

function parseCatalogParams(sp: Record<string, string | string[] | undefined>): CatalogView {
  const one = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string).trim() : "");
  const category = one("category");
  const state = one("state");
  return {
    q: one("q"),
    category: isKnownCategory(category) ? category : undefined,
    state: isKnownState(state) ? state : undefined,
    view: one("view") === "inventory" ? "inventory" : "catalog",
  };
}
```

Then move the "Needs attention" `<section>` JSX into `AttentionPanel({ rows })` and the toolbar (role="tablist" + filter selects, lines ~108–160) into `CatalogToolbar({ view, category, state, q })` in the same folder. Target: `HomePage` < 80 lines, CC < 10.

### #4 — `AccordionGallery`, CC 45, `src/components/AccordionGallery.tsx:43`

A 258-line GSAP accordion with 17 props, 7 refs, and one `applyLayout` callback that owns every animation decision (layout math, parallax, grayscale, label reveal). Decompose, don't rewrite:

1. **Extract pure math** (testable, no React): `layoutFor(count, expandRatio)` → `{ grow, mediaSize }`; `panelTilt(active, i, vertical)` → rotation props; `mediaDrift(active, i, parallax, mediaSize)` → transform props. These are the `Math.min/max` expressions inside `applyLayout` today.
2. **Extract the timeline builder** into `buildAccordionTimeline(tl, { panels, media, bars, text, active, config })` — `applyLayout` becomes: kill old timeline → build new → play.
3. **Split props** into `content` (items, labels, colors) and `motion` (duration, ease, parallax, tilt, stagger) groups, each with defaults — halves the parameter surface callers see.

The existing behavior contracts to preserve: `prefers-reduced-motion` short-circuit (`dur = 0`), first-run no-animate (`firstRunRef`), and the timeline-kill-before-rebuild ordering (prevents animation stacking).

### #5 — `SideRays`, CC 43 (+`frame` CC 21), `src/components/SideRays.tsx`

A shader-driven hero effect mixing four concerns in one module. Move the pure helpers out — they are already side-effect-free:

```ts
// src/components/side-rays/color.ts  (moved verbatim from SideRays.tsx:197-210)
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
export const wrapAngle = (angle: number) =>
  ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
export function parseColor(value: string): number[] { /* existing body */ }
```

Then in the component file: `geometryFor` → `side-rays/geometry.ts`; `frame` (CC 21) → split into `uniformsFor(frame)` and `raysFor(frame)` inside a `side-rays/animation.ts`; `SideRays` keeps only refs + GSAP lifecycle. Verify pixel-identical output via the existing hero on `/` before/after (side-by-side screenshot at two frame times) — visual code, no unit seam.

## 6. Remediation Roadmap

**P0 — correctness-adjacent, small (≤ 1 session)**
1. `catalog/actions.ts:227` `nextSlug` — replace the all-slugs scan with candidate probing (generate `slug`, `slug-2`, `slug-3`… and `findFirst` until free). Removes the only `unbounded-query` with unbounded growth (§2).
2. `showcase/actions.ts:173` Top-5 validation loop → one `prisma.item.findMany({ where: { id: { in: ids }, state: { in: SHOWCASE_STATES } } })` and diff the sets.
3. Decide the `unchecked-db-result` policy: for actions where "did anything change?" matters (archive-mending, listing take-downs), assert `updateMany`/`deleteMany` counts; elsewhere document Prisma's throw-on-failure as the error path.

**P1 — structural (per-file sessions, each green under the 167-test suite — verify count before/after with `npm test`)**
4. §5 #1 + #2 (pure-function extractions — lowest risk, highest value).
5. §5 #3 (HomePage) and split `family/items/[id]/page.tsx` (1,153 lines): the flagged `RecordSection`/`SaleSection`/`EstimateResults`/`LifecycleCard` become dossier-tab components — the file already imports per-concern form modules, so the seams exist.
6. §5 #4 + #5 (animation components — last, visually verified).

**P2 — hygiene**
7. Test suites: split `conditional-test-logic` (11) and `assertion-roulette` (9) occurrences while touching those suites anyway.
8. `scripts-dump-photos.ts` — untracked dev utility; move out of the repo or delete (it also carries a `debug-console-in-prod` and an `unbounded-query`).

**Tooling notes**
- `vibecop init` installed `.claude/settings.json` (PostToolUse hook, blocks on findings). Keep or delete by taste; it is untracked.
- The default scan includes `src/generated/prisma/**` (38 findings, all noise). Scope scans to project code: `npx vibecop scan src --max-findings 500` and subtract `src/generated`, or use a config file (`--config`) with excludes per the vibecop docs.
- Suggested baseline practice: `--diff main` on feature branches; the flagged set is finite and §5-#1/#2/#4/#5 should move it below 150 findings.

## 7. Post-Refactor Re-Scan (2026-11-01)

§5 #1–#4 were executed (extract `parseAttribute`, extract `declaredValueIdr`/`bestForwarderFloor`, split `HomePage` into `home-sections.tsx`, bounded `nextSlug` probing). All 167 tests green and `tsc --noEmit` clean after every step.

| Metric | Before | After | Note |
| --- | --- | --- | --- |
| Errors | 21 | **18** | The 3 CC ≥ 21 `god-function` errors eliminated |
| Warnings | 122 | 127 | See artifact note below |
| Total | 185 | 186 | — |
| `family/page.tsx` findings | 1 (E) | **0** | `HomePage`: 205 lines / CC 25 → 58-line orchestrator, unflagged |
| `validateItemForm` | CC 23 (E) | CC 16 (W) | 77 → 62 lines |
| `listingFloor` | CC 21 (E) | CC 15 (W) | 136 → 100 lines |
| `catalog/actions.ts` findings | 9 | 8 | `nextSlug` full-slug scan gone (`unbounded-query` non-test 20 → 19) |

**Why warnings ticked up:** decomposition splits one flagged function into smaller siblings that still cross the detector's ~50-line warning floor (`bestForwarderFloor` 51 lines/CC 5; `CatalogToolbar` 90 lines/CC 6; `CatalogResults` 77 lines/CC 12). The complexity reductions are real; the residual warnings are threshold artifacts of splitting, not new debt. Optional follow-up if chasing counts: extract `floorForRateCard` from `bestForwarderFloor` (drops it to ~20 lines) and `CatalogItemCard` from `CatalogResults`.

---

## Addendum — 2026-11-28 (status, not a re-audit)

This report is the 2026-11-01 audit of that day's code; it is kept as a
historical record, not rewritten. What happened since, in brief:

- The refactor this report prescribed shipped as commit `8ce8f05` (2026-11-01)
  and was verified by the Owner's acceptance of the showcase tickets.
- The codebase has since grown the REST API layer (ADR-0005, 2026-11-14→17):
  `src/lib/api/*` machinery, `write-service.ts` use-case modules per write
  domain, and `tests/api/*` suites — structure that follows this report's
  one-seam-per-concern recommendation rather than contradicting it.
- The two-decade-old counts above (21→18 errors) no longer describe the
  tree; the living quality gates are CI (`verify.yml` runs tsc · lint ·
  tests · migration diff on every push) and the suite (506 tests as of this
  addendum). Re-run the audit fresh if a new snapshot is wanted.
