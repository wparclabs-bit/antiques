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
