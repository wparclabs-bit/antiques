import { expect, test } from "vitest";

// The sales-research dataset behind /family/research (Owner request,
// 2026-11-04). Pure-module checks: row count, range sanity, derived totals
// and the ship-worthiness rule — the page renders this data verbatim.

import {
  ADJUSTER,
  DEAL_MECHANICS,
  DEEP_DIVE_DATE,
  DESTINATIONS,
  ID_CHANNELS,
  MARKET_WATCH,
  NEGOTIATION_PLAYBOOK,
  PIECES,
  PIECE_CATEGORIES,
  PRICE_EVIDENCE,
  RESEARCH_DATE,
  SELLER_SAFETY,
  SHIP_WORTH_USD_PER_M3,
  TOTALS,
  VENUE_CENSUS,
  VERIFICATION_CHECKLIST,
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
  // 22 central-Bandung venues + 3 Jakarta auctions + 2026-11-06 outer ring (2 receivers + 1 FB buyer pool)
  expect(VENUE_CENSUS.length).toBe(28);
  const kinds = new Set(VENUE_CENSUS.map((v) => v.kind));
  expect([...kinds].sort()).toEqual(["Auction", "Event", "Market", "Online", "Shop"].sort());
  expect(VENUE_CENSUS.filter((v) => v.kind === "Auction")).toHaveLength(3);
  for (const venue of VENUE_CENSUS) {
    expect(venue.fit, venue.name).toMatch(/^[●●○]{3}$/);
    expect(venue.evidence.length, venue.name).toBeGreaterThan(0);
    expect(venue.contact.length, venue.name).toBeGreaterThan(0);
  }
  const blob = VENUE_CENSUS.map((v) => `${v.name} ${v.specialty} ${v.deal}`).join(" ");
  expect(blob).toMatch(/JUAL BELI/); // Warjo confirmed buying outright
  expect(blob).toMatch(/vinyl/i); // Garasi Opa repositioned
  expect(blob).toMatch(/hacked/i); // 372kayu IG caution
  expect(blob).toMatch(/regulator/i); // clock specialist lead
  expect(blob).toMatch(/Cikapundung/i); // markets present
  expect(blob).toMatch(/Sidharta/); // auctions present
  // every original seed lead survives into the census
  for (const seed of ["Warjo Antik", "372kayu", "Garasi Opa", "Antique Asep", "Baraya Bandung"]) {
    expect(blob, seed).toMatch(new RegExp(seed, "i"));
  }
});

test("the 2026-11-06 outer ring adds only VERIFIED furniture receivers", () => {
  // Owner filter: stores that receive antique furniture only — Cimahi/KBB/Jatinangor
  // found NONE (honest negative), so the outer-ring rows are Antapani + Margaasih + FB.
  const outer = VENUE_CENSUS.filter((v) => /Antapani Tengah|Margaasih|jasa bongkar/.test(`${v.area} ${v.name}`));
  expect(outer.length).toBeGreaterThanOrEqual(3);
  for (const venue of outer) {
    expect(`${venue.deal} ${venue.specialty}`, venue.name).toMatch(/terima|JUAL BELI|jual beli/i);
    expect(venue.evidence, venue.name).toMatch(/2026-11-06/);
  }
  const blob = VENUE_CENSUS.map((v) => `${v.name} ${v.area} ${v.specialty}`).join(" ");
  expect(blob).toMatch(/Parakan Saat/); // the strongest outer-ring receiver
  expect(blob).toMatch(/Taman Kopo Indah/); // Kab. Bandung south receiver
  expect(blob).toMatch(/kayu bekas jati/i); // the FB buyer pool
});

test("price evidence carries dated Bandung/ID asks incl. borongan floors", () => {
  expect(PRICE_EVIDENCE.length).toBeGreaterThanOrEqual(28);
  for (const row of PRICE_EVIDENCE) {
    expect(row.item.length).toBeGreaterThan(0);
    expect(row.where.length).toBeGreaterThan(0);
    expect(row.price.length).toBeGreaterThan(0);
  }
  const blob = PRICE_EVIDENCE.map((r) => `${r.item} ${r.where} ${r.price} ${r.note ?? ""}`).join(" ");
  expect(blob).toMatch(/OLX Bandung/); // local asks
  expect(blob).toMatch(/borongan/i); // house-clearance floors
  expect(blob).toMatch(/pasaran/i); // the ask-vs-pasaran spread
});

test("the negotiation playbook has the seven ordered steps", () => {
  expect(NEGOTIATION_PLAYBOOK).toHaveLength(7);
  expect(NEGOTIATION_PLAYBOOK[0]).toMatch(/3–5 dealers/i);
  expect(NEGOTIATION_PLAYBOOK.join(" ")).toMatch(/never enter a borongan/i);
  expect(NEGOTIATION_PLAYBOOK.join(" ")).toMatch(/BPCB Jabar/);
});

test("the verification checklist covers the old claims with dated verdicts", () => {
  expect(VERIFICATION_CHECKLIST.length).toBeGreaterThanOrEqual(10);
  for (const row of VERIFICATION_CHECKLIST) {
    expect(row.claim.length).toBeGreaterThan(0);
    expect(row.verdict).toMatch(/STILL TRUE|CHANGED|CONFIRMED|WEAK|hacked|no post-2024/i);
  }
});

test("the USA destination reflects the 2025 tariff stack", () => {
  const usa = DESTINATIONS.find((d) => d.country === "USA");
  expect(usa?.friction).toMatch(/Section 232/);
});
