import { expect, test } from "vitest";
import { parseCurrencyCode } from "./display";

// Pure suite: the one currency rule every money-reading action shares.
// Callers trim; parseCurrencyCode owns the rest. The raw-value pattern is
// the point — a locale-aware toUpperCase() folds "ı" (U+0131) into ASCII
// "I" and lets a Kelvin sign through, so "usd" typed with a Turkish
// keyboard became "USD" and "us\u212A" survived the old pattern.

test("ASCII codes fold to uppercase", () => {
  expect(parseCurrencyCode("usd")).toBe("USD");
  expect(parseCurrencyCode("USD")).toBe("USD");
  expect(parseCurrencyCode("eur")).toBe("EUR");
  expect(parseCurrencyCode("idr")).toBe("IDR");
});

test("non-ASCII lookalikes are rejected, not folded", () => {
  expect(parseCurrencyCode("ısd")).toBeNull(); // dotless i, U+0131
  expect(parseCurrencyCode("us\u212A")).toBeNull(); // Kelvin sign, U+212A
  expect(parseCurrencyCode("İsd")).toBeNull(); // dotted capital I
});

test("everything that is not exactly three letters is rejected", () => {
  expect(parseCurrencyCode("")).toBeNull();
  expect(parseCurrencyCode("usd1")).toBeNull();
  expect(parseCurrencyCode("US D")).toBeNull();
  expect(parseCurrencyCode("u$d")).toBeNull();
  expect(parseCurrencyCode("us")).toBeNull();
});

// ---------------------------------------------------------------------------
// Phase 5.5 (Owner, 2026-11-28): the public dimension chip gains labels and
// the Indonesian P×L×T order (panjang = length, lebar = width, tinggi =
// height). Unlabeled "75 × 70 × 70 cm" forced every reader to guess which
// number was which — the Owner circled it on the live category page.
// The map follows the warehouse convention: depthCm is the horizontal
// length (panjang), widthCm the width (lebar), heightCm the height (tinggi).
// ---------------------------------------------------------------------------

import { dimensionChip } from "./display";

const MEASUREMENTS = { heightCm: 75, widthCm: 70, depthCm: 70 };

test("the ID chip reads P × L × T (panjang, lebar, tinggi)", () => {
  expect(dimensionChip(MEASUREMENTS, "id")).toBe("P 70 × L 70 × T 75 cm");
});

test("the EN chip reads L × W × H (length, width, height)", () => {
  expect(dimensionChip(MEASUREMENTS, "en")).toBe("L 70 × W 70 × H 75 cm");
});

test("partial measurements label only what exists", () => {
  expect(dimensionChip({ heightCm: 30 }, "id")).toBe("T 30 cm");
  expect(dimensionChip({ widthCm: 40, heightCm: 30 }, "en")).toBe(
    "W 40 × H 30 cm"
  );
});

test("no measurements means no chip", () => {
  expect(dimensionChip({}, "id")).toBeNull();
});
