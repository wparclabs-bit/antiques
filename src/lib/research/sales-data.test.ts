import { expect, test } from "vitest";

// The sales-research dataset behind /family/research (Owner request,
// 2026-11-04). Pure-module checks: row count, range sanity, derived totals
// and the ship-worthiness rule — the page renders this data verbatim.

import {
  ADJUSTER,
  BANDUNG_PLACES,
  DESTINATIONS,
  ID_CHANNELS,
  PIECES,
  PIECE_CATEGORIES,
  SHIP_WORTH_USD_PER_M3,
  TOTALS,
  shipWorthy,
} from "./sales-data";

test("the research covers all 40 sellable pieces (sold 'Jati' excluded)", () => {
  expect(PIECES).toHaveLength(40);
  expect(new Set(PIECES.map((piece) => piece.name)).size).toBe(40);
  expect(TOTALS.pieces).toBe(40);
});

test("every price range is ordered and the dealer floor sits under the ask", () => {
  for (const piece of PIECES) {
    for (const [lo, hi] of [
      piece.idDealer,
      piece.idAsk,
      piece.idNew,
      piece.abSold,
      piece.abAsk,
      piece.abNew,
    ]) {
      expect(lo, piece.name).toBeLessThanOrEqual(hi);
      expect(lo, piece.name).toBeGreaterThan(0);
    }
    const dealerMid = (piece.idDealer[0] + piece.idDealer[1]) / 2;
    const askMid = (piece.idAsk[0] + piece.idAsk[1]) / 2;
    expect(dealerMid, piece.name).toBeLessThan(askMid);
    expect(piece.m3, piece.name).toBeGreaterThan(0);
  }
});

test("all five categories are represented", () => {
  const seen = new Set(PIECES.map((piece) => piece.category));
  expect([...seen].sort()).toEqual([...PIECE_CATEGORIES].sort());
});

test("ship-worthiness follows the $500-per-cubic-metre rule", () => {
  for (const piece of PIECES) {
    const askMid = (piece.abAsk[0] + piece.abAsk[1]) / 2;
    expect(shipWorthy(piece), piece.name).toBe(askMid / piece.m3 >= SHIP_WORTH_USD_PER_M3);
  }
});

test("totals equal the sum of the row midpoints", () => {
  const idAsk = PIECES.reduce((sum, piece) => sum + (piece.idAsk[0] + piece.idAsk[1]) / 2, 0);
  const abAsk = PIECES.reduce((sum, piece) => sum + (piece.abAsk[0] + piece.abAsk[1]) / 2, 0);
  expect(TOTALS.idAsk).toBeCloseTo(idAsk, 1);
  expect(Math.abs(TOTALS.abAsk - abAsk)).toBeLessThan(1);
});

test("the reference tables are populated", () => {
  expect(BANDUNG_PLACES.length).toBeGreaterThanOrEqual(6);
  expect(ID_CHANNELS).toHaveLength(10);
  expect(DESTINATIONS.length).toBeGreaterThanOrEqual(6);
  expect(ADJUSTER.length).toBeGreaterThanOrEqual(6);
});
