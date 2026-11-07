import { expect, test } from "vitest";
import { computePriceFloor } from "./estimates";

// Pure suite: the Price Floor math and its Batch E finiteness guards. A 100%
// marketplace fee or a zero FX rate used to send the floor to Infinity and
// ride it all the way into the UI.

const base = {
  costBasisIdr: 1_000_000,
  shippingIdr: 250_000,
  insuranceIdr: 50_000,
  marginPercent: 20,
  feePercent: 10,
  fxIdrPerUnit: 16_000,
};

test("a normal floor computes every component", () => {
  const floor = computePriceFloor(base);
  expect(floor).not.toBeNull();
  expect(floor!.costsIdr).toBe(1_300_000);
  expect(floor!.marginIdr).toBe(260_000);
  expect(floor!.floorIdr).toBeGreaterThan(floor!.subtotalIdr);
  expect(Number.isFinite(floor!.floorPrice)).toBe(true);
});

test("1e6-scale inputs stay finite", () => {
  const floor = computePriceFloor({ ...base, costBasisIdr: 1_000_000_000 });
  expect(floor).not.toBeNull();
  expect(Number.isFinite(floor!.floorIdr)).toBe(true);
  expect(Number.isFinite(floor!.floorPrice)).toBe(true);
});

test("a 100% fee divides by zero — the floor is null, not Infinity", () => {
  expect(computePriceFloor({ ...base, feePercent: 100 })).toBeNull();
});

test("a zero FX rate sends floorPrice to Infinity — the floor is null", () => {
  expect(computePriceFloor({ ...base, fxIdrPerUnit: 0 })).toBeNull();
});
