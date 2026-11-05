import { expect, test } from "vitest";

// The sales-research dataset behind /family/research (Owner request,
// 2026-11-04). Pure-module checks: row count, range sanity, derived totals
// and the ship-worthiness rule — the page renders this data verbatim.

import {
  ADJUSTER,
  BANDUNG_PLACES,
  DEAL_MECHANICS,
  DEEP_DIVE_DATE,
  DESTINATIONS,
  ID_CHANNELS,
  MARKET_WATCH,
  PIECES,
  PIECE_CATEGORIES,
  RESEARCH_DATE,
  SELLER_SAFETY,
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

test("the 2026-11-05 deep dive is layered on top of the original research", () => {
  expect(RESEARCH_DATE).toBe("2026-11-04");
  expect(DEEP_DIVE_DATE).toBe("2026-11-05");
});

test("deal mechanics carry the deep-dive findings", () => {
  // consignment norm, dealer first-offer range, borongan rescue pricing, payment rule
  expect(DEAL_MECHANICS.length).toBeGreaterThanOrEqual(4);
  for (const row of DEAL_MECHANICS) {
    expect(row.label.length).toBeGreaterThan(0);
    expect(row.value.length).toBeGreaterThan(0);
  }
  const blob = DEAL_MECHANICS.map((row) => `${row.label} ${row.value}`).join(" ");
  expect(blob).toMatch(/10–25%/); // titip-jual norm
  expect(blob).toMatch(/30–50%/); // dealer first offer vs private ask
  expect(blob).toMatch(/20–40%/); // borongan rescue pricing
});

test("seller safety covers the documented scam patterns", () => {
  // fake transfer proof, DP + fake courier, triangle, pickup-fee collectors, titip scam
  expect(SELLER_SAFETY.length).toBeGreaterThanOrEqual(5);
  const blob = SELLER_SAFETY.map((row) => `${row.risk} ${row.rule}`).join(" ");
  expect(blob).toMatch(/transfer/i);
  expect(blob).toMatch(/truck|courier/i);
});

test("market watch is dated and every signal says what it means for the sale", () => {
  expect(MARKET_WATCH.length).toBeGreaterThanOrEqual(6);
  for (const row of MARKET_WATCH) {
    expect(row.date).toMatch(/20(2[3-6])/); // 2023–2026 window only
    expect(row.signal.length).toBeGreaterThan(0);
    expect(row.soWhat.length).toBeGreaterThan(0);
  }
});

test("the deep-dive venue map grew and keeps the caution flags", () => {
  // seeds + Pasar Nostalgia, Elyo, The Woodstore, Jam Retro, Astana Anyar, Suryani, Vintage Market
  expect(BANDUNG_PLACES.length).toBeGreaterThanOrEqual(14);
  const blob = BANDUNG_PLACES.map((p) => `${p.name} ${p.specialty} ${p.deal}`).join(" ");
  expect(blob).toMatch(/JUAL BELI/); // Warjo confirmed buying outright
  expect(blob).toMatch(/vinyl/i); // Garasi Opa repositioned
  expect(blob).toMatch(/hacked/i); // 372kayu IG caution
  expect(blob).toMatch(/regulator/i); // clock specialist lead
});

test("the USA destination reflects the 2025 tariff stack", () => {
  const usa = DESTINATIONS.find((d) => d.country === "USA");
  expect(usa?.friction).toMatch(/Section 232/);
});
