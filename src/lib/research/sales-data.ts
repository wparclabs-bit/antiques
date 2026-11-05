// The family's sales research (Owner request, 2026-11-04): five research
// tracks distilled into typed data — the /family/research page renders this
// and nothing else, so the page can never leak anything not listed here.
// Research date 2026-11-04; full method + sources in
// .scratch/research/antiques-sales-strategy-bandung-abroad.md.
//
// DEEP DIVE (Owner request, 2026-11-05): a three-track re-research of the
// Bandung antiques scene across 2023–2026 (venues / deal mechanics + prices /
// trends + verification) — method + sources in
// .scratch/research/bandung-antique-stores-deep-dive-2023-2026.md. It grew the
// venue map, added the deal-mechanics / seller-safety / market-watch sections,
// and updated the tariff row; the per-piece price calibration held and is
// unchanged.
//
// Units: Indonesian prices in Rp JUTA (millions), abroad in USD.
// Every number is SOURCED (see the md) or an ESTIMATE derived from category
// comparables sized by the piece's own record — market research, not an
// appraisal. Dealer ≈ 40–50% of realistic ask (Indonesian antik-trade norm).

export const RESEARCH_DATE = "2026-11-04";
export const DEEP_DIVE_DATE = "2026-11-05";
export const FX_RP_PER_USD = 16000;
export const FREIGHT_USD_PER_M3 = 170; // sea LCL Europe benchmark
// The research rule of thumb: only freight pieces whose abroad value
// exceeds $500 per cubic metre — everything else loses money shipped.
export const SHIP_WORTH_USD_PER_M3 = 500;

export type PriceRange = [number, number];

export type PieceRow = {
  name: string;
  nameEn: string;
  category: "Seating" | "Tables" | "Cabinets & Storage" | "Decor" | "Art";
  size: string;
  material: string;
  /** Cubic metres estimated from the piece's own recorded dimensions. */
  m3: number;
  /** Indonesian prices, Rp juta. dealer = buyout today; ask = private sale; new = Jepara reproduction floor. */
  idDealer: PriceRange;
  idAsk: PriceRange;
  idNew: PriceRange;
  /** Abroad prices, USD. sold = auction/dealer realized; ask = retail listing; new = export FOB. */
  abSold: PriceRange;
  abAsk: PriceRange;
  abNew: PriceRange;
};

export type RowSeed = {
  name: string;
  nameEn: string;
  category: PieceRow["category"];
  size: string;
  material: string;
  dims: [number, number, number];
  idDealer: PriceRange;
  idAsk: PriceRange;
  idNew: PriceRange;
  abSold: PriceRange;
  abAsk: PriceRange;
  abNew: PriceRange;
};

const p = (seed: RowSeed): PieceRow => ({
  name: seed.name,
  nameEn: seed.nameEn,
  category: seed.category,
  size: seed.size,
  material: seed.material,
  // True volume at 3 decimals — flat pieces (frames, lintels: 2–4 cm deep)
  // have tiny but non-zero m³, which the freight rule depends on.
  m3: Math.max(0.001, Math.round((seed.dims[0] * seed.dims[1] * seed.dims[2]) / 1000) / 1000),
  idDealer: seed.idDealer,
  idAsk: seed.idAsk,
  idNew: seed.idNew,
  abSold: seed.abSold,
  abAsk: seed.abAsk,
  abNew: seed.abNew,
});

export const PIECES: PieceRow[] = [
  p({ name: "Kursi Betawi Bubut Kulit Merah", nameEn: "Betawi Bobbin Armchair, Leather", category: "Seating", size: "H71 · bobbin", material: "Jati", dims: [71, 61, 65], idDealer: [1, 2], idAsk: [2.5, 5], idNew: [1.2, 2.5], abSold: [400, 900], abAsk: [2500, 5000], abNew: [130, 400] }),
  p({ name: "Kursi Malas Jati Bubut Kulit Merah", nameEn: "Bobbin Teak Easy Chair, Leather", category: "Seating", size: "H102", material: "Teak", dims: [102, 65, 90], idDealer: [0.7, 1.5], idAsk: [1.5, 3], idNew: [1, 2], abSold: [300, 700], abAsk: [1250, 2250], abNew: [200, 300] }),
  p({ name: "Kursi Rendah Ukir Emas Jawa", nameEn: "Low Javanese Carved Armchair, Gilded", category: "Seating", size: "H74 · gilded", material: "Teak", dims: [74, 60, 45], idDealer: [1, 2], idAsk: [2, 5], idNew: [1.5, 3], abSold: [300, 700], abAsk: [1000, 2500], abNew: [150, 350] }),
  p({ name: "Kursi Rotan Anyam Jati Tua", nameEn: "Teak Armchair, Woven Rattan", category: "Seating", size: "H93", material: "Teak+Bamboo", dims: [93, 63, 86], idDealer: [1, 2], idAsk: [2.5, 5], idNew: [1.2, 2.5], abSold: [300, 700], abAsk: [1000, 2500], abNew: [150, 400] }),
  p({ name: "Sofa Rotan Anyam Kayu Tua", nameEn: "Two-Seater Rattan Bench", category: "Seating", size: "W126", material: "Jati+Bamboo", dims: [93, 126, 70], idDealer: [1, 2], idAsk: [2, 4.5], idNew: [1.5, 3], abSold: [200, 500], abAsk: [500, 1200], abNew: [150, 400] }),
  p({ name: "Sofa Rotan Anyam Jati Honey", nameEn: "Honey Teak Rattan Loveseat", category: "Seating", size: "W126", material: "Jati+Bamboo", dims: [93, 126, 70], idDealer: [1, 2], idAsk: [2, 4.5], idNew: [1.5, 3], abSold: [200, 500], abAsk: [500, 1200], abNew: [150, 400] }),
  p({ name: "Sofa Ukir Kolonial Kain Salmon", nameEn: "Carved Colonial Sofa, Salmon", category: "Seating", size: "W210", material: "Jati", dims: [90, 210, 54], idDealer: [2, 4], idAsk: [4, 9], idNew: [4, 8], abSold: [400, 1000], abAsk: [2000, 6100], abNew: [400, 800] }),
  p({ name: "Meja Bulat Kaki Puntir 2 Tingkat", nameEn: "Round 2-Tier Table, Bobbin Legs", category: "Tables", size: "H61 · 2-tier", material: "Jati", dims: [61, 55, 55], idDealer: [1, 2], idAsk: [2, 4], idNew: [1.5, 3.5], abSold: [300, 800], abAsk: [600, 2900], abNew: [100, 350] }),
  p({ name: "Meja Bulat Kaki Lengkung Silang", nameEn: "Round Table, Curved Cross Legs", category: "Tables", size: "H50", material: "Teak", dims: [50, 60, 60], idDealer: [1, 2], idAsk: [2, 4], idNew: [1.5, 3.5], abSold: [300, 800], abAsk: [600, 2900], abNew: [100, 350] }),
  p({ name: "Meja Bulat Kaki Bola Batau", nameEn: "Round Table, Ball-Turned Legs (marble)", category: "Tables", size: "H71 · marble", material: "Teak+Marble", dims: [71, 65, 65], idDealer: [1.5, 3], idAsk: [2.5, 6], idNew: [1.75, 3], abSold: [300, 800], abAsk: [800, 1800], abNew: [120, 350] }),
  p({ name: "Meja Kopi Bulat Kaki Tebal", nameEn: "Round Low Coffee Table, Thick Legs", category: "Tables", size: "H75", material: "Jati", dims: [75, 70, 70], idDealer: [0.8, 1.5], idAsk: [1.5, 3], idNew: [1, 2], abSold: [200, 500], abAsk: [500, 1500], abNew: [100, 300] }),
  p({ name: "Meja Kopi Bali Ukir Segi Enam", nameEn: "Bali Carved Hexagonal Coffee Table", category: "Tables", size: "H43 · hex", material: "Teak", dims: [43, 82, 82], idDealer: [1, 2], idAsk: [2.5, 5], idNew: [1.5, 3], abSold: [200, 600], abAsk: [2000, 3900], abNew: [80, 250] }),
  p({ name: "Meja Tamu Ukir Relief Bali", nameEn: "Carved Coffee Table, Bali Relief", category: "Tables", size: "W160", material: "Teak", dims: [47, 160, 80], idDealer: [1, 2], idAsk: [2.5, 5], idNew: [1.5, 3], abSold: [300, 800], abAsk: [1500, 3000], abNew: [100, 300] }),
  p({ name: "Meja Bulat Marmer Kaki Ukir", nameEn: "Round Marble-Top, Carved Pedestal", category: "Tables", size: "H40 · marble", material: "Jati+Marmer", dims: [40, 85, 85], idDealer: [1.5, 3], idAsk: [2.5, 6.5], idNew: [1.75, 3], abSold: [300, 600], abAsk: [800, 1500], abNew: [80, 250] }),
  p({ name: "Meja Marmer Bulat Kaki Besi", nameEn: "Round Marble Table, Iron Base", category: "Tables", size: "H45 · marble", material: "Brass+Marble", dims: [45, 40, 40], idDealer: [1, 2], idAsk: [1.5, 4], idNew: [1, 2], abSold: [200, 400], abAsk: [600, 1000], abNew: [80, 200] }),
  p({ name: "Meja Marmer Kaki Ukir Kolonial", nameEn: "Marble-Top Table, Carved Base", category: "Tables", size: "H75 · marble", material: "Teak+Marble", dims: [75, 85, 61], idDealer: [1.5, 3], idAsk: [2.5, 6.5], idNew: [1.75, 3], abSold: [300, 600], abAsk: [800, 1500], abNew: [80, 250] }),
  p({ name: "Meja Sudut Marmer 3 Tingkat", nameEn: "3-Tier Marble Corner Table", category: "Tables", size: "H68 · marble", material: "Jati+Marmer", dims: [68, 40, 40], idDealer: [1, 2.5], idAsk: [2, 5], idNew: [1.5, 3], abSold: [150, 400], abAsk: [300, 800], abNew: [80, 200] }),
  p({ name: "Meja Makan Marmer Ukir Kolonial", nameEn: "Marble-Top Dining Table, Carved", category: "Tables", size: "D120 · marble", material: "Teak+Marble", dims: [75, 120, 120], idDealer: [3, 6], idAsk: [6, 12], idNew: [4, 8], abSold: [800, 1500], abAsk: [1595, 3000], abNew: [150, 400] }),
  p({ name: "Lemari Hias Jati Kaca Kolonial", nameEn: "Large Colonial Teak Display Cabinet", category: "Cabinets & Storage", size: "H206 W220", material: "Teak", dims: [206, 220, 58], idDealer: [8, 12], idAsk: [18, 25], idNew: [2, 5], abSold: [1000, 2500], abAsk: [4000, 12500], abNew: [400, 600] }),
  p({ name: "Lemari Oval Kaca Kaki Lengkung", nameEn: "Oval Vitrine, Curved Glass", category: "Cabinets & Storage", size: "H80", material: "Jati", dims: [80, 80, 50], idDealer: [2, 4], idAsk: [4, 8], idNew: [3, 6], abSold: [300, 800], abAsk: [800, 2500], abNew: [150, 400] }),
  p({ name: "Lemari Dinding Ukir Kaca Kisi", nameEn: "Wall Cabinet, Glass-Grid Doors", category: "Cabinets & Storage", size: "H72", material: "Jati", dims: [72, 70, 25], idDealer: [1, 2], idAsk: [2, 4.5], idNew: [2, 3.5], abSold: [150, 400], abAsk: [300, 800], abNew: [100, 250] }),
  p({ name: "Lemari Madura Ukir Emas Mahkota", nameEn: "Madura Gilt Cabinet, Crown Top", category: "Cabinets & Storage", size: "H174 · gilt", material: "Jati", dims: [174, 87, 44], idDealer: [2, 5], idAsk: [5, 12], idNew: [5.5, 10], abSold: [500, 1500], abAsk: [1500, 4000], abNew: [300, 700] }),
  p({ name: "Lemari Dinding Ukir Emas Hitam", nameEn: "Black-Gold Carved Wall Cabinet", category: "Cabinets & Storage", size: "H60 (small)", material: "Jati", dims: [60, 40, 15], idDealer: [0.5, 1], idAsk: [1, 2], idNew: [0.8, 1.5], abSold: [100, 300], abAsk: [200, 500], abNew: [60, 150] }),
  p({ name: "Peti Duduk Ukir Kolonial", nameEn: "Carved Storage Chest Bench", category: "Cabinets & Storage", size: "W98", material: "Teak", dims: [63, 98, 44], idDealer: [2, 3.5], idAsk: [4, 9], idNew: [1.2, 3], abSold: [250, 500], abAsk: [500, 1500], abNew: [100, 300] }),
  p({ name: "Bingkai Ukir Bunga Kayu Cokelat", nameEn: "Carved Floral Picture Frame", category: "Decor", size: "H38 (small)", material: "Teak", dims: [38, 31, 2], idDealer: [0.2, 0.6], idAsk: [0.5, 1.5], idNew: [0.1, 0.6], abSold: [30, 100], abAsk: [80, 250], abNew: [15, 60] }),
  p({ name: "Bingkai Ukir Besar Mahoni Tua", nameEn: "Large Carved Frame", category: "Decor", size: "H68", material: "Albacia", dims: [68, 55, 2], idDealer: [0.3, 0.8], idAsk: [0.8, 2.8], idNew: [0.1, 1], abSold: [40, 150], abAsk: [100, 300], abNew: [20, 80] }),
  p({ name: "Cermin Jendela Madura Ukir Kuno", nameEn: "Madura Wall Mirror with Shutters", category: "Decor", size: "H110", material: "Jati", dims: [110, 95, 4], idDealer: [0.8, 2], idAsk: [1.5, 4], idNew: [0.9, 1.9], abSold: [150, 400], abAsk: [400, 975], abNew: [33, 80] }),
  p({ name: "Gantungan Baju Cermin Marmer Kolonial", nameEn: "Colonial Hall Stand, Mirror+Marble", category: "Decor", size: "H197", material: "Jati", dims: [197, 75, 35], idDealer: [1.5, 3], idAsk: [3, 7], idNew: [1, 2.5], abSold: [200, 500], abAsk: [400, 900], abNew: [100, 250] }),
  p({ name: "Gantungan Topi Dinding Ukir Jati", nameEn: "Carved Wall Hat/Coat Rack", category: "Decor", size: "W150", material: "Teak", dims: [70, 150, 20], idDealer: [0.8, 1.5], idAsk: [1.5, 3], idNew: [0.2, 1], abSold: [100, 300], abAsk: [250, 600], abNew: [40, 120] }),
  p({ name: "Guci Kayu Jati Bubut Besar", nameEn: "Large Turned Teak Floor Vase", category: "Decor", size: "H100", material: "Teak", dims: [100, 30, 30], idDealer: [0.3, 0.6], idAsk: [0.5, 1.5], idNew: [0.1, 0.3], abSold: [40, 120], abAsk: [100, 250], abNew: [15, 50] }),
  p({ name: "Jam Dinding Regulator Kolonial", nameEn: "Colonial Regulator Wall Clock", category: "Decor", size: "H90 · clock", material: "Jati", dims: [90, 40, 20], idDealer: [1, 3], idAsk: [2, 10], idNew: [0.3, 0.6], abSold: [150, 400], abAsk: [485, 595], abNew: [60, 120] }),
  p({ name: "Jendela Kunci Jati Ukir Kuno", nameEn: "Carved Teak Shuttered Window (pair)", category: "Decor", size: "H130 (pair)", material: "Teak", dims: [130, 120, 2.5], idDealer: [1.5, 3], idAsk: [3, 6], idNew: [1, 3], abSold: [200, 500], abAsk: [500, 1200], abNew: [60, 180] }),
  p({ name: "Partisi Ukir Bali 2 Panel", nameEn: "Carved Bali 2-Panel Room Divider", category: "Decor", size: "H180", material: "Teak", dims: [180, 110, 30], idDealer: [1, 2], idAsk: [2, 4], idNew: [1.1, 2], abSold: [300, 800], abAsk: [1200, 2800], abNew: [150, 400] }),
  p({ name: "Ukiran Dinding Barong Bali", nameEn: "Carved Barong Mask Wall Plaque", category: "Decor", size: "W95", material: "Jati", dims: [25, 95, 3], idDealer: [0.3, 1], idAsk: [0.6, 3], idNew: [0.4, 1.3], abSold: [50, 300], abAsk: [150, 500], abNew: [20, 80] }),
  p({ name: "Ukiran Dinding Perahu Kalimantan", nameEn: "Kalimantan Carved Boat Wall Panel", category: "Decor", size: "W190", material: "Albacia", dims: [34, 190, 3], idDealer: [0.8, 2], idAsk: [1.5, 4], idNew: [0.5, 1.5], abSold: [100, 300], abAsk: [250, 765], abNew: [30, 100] }),
  p({ name: "Ukiran Lengkung Kayu Klasik", nameEn: "Large Carved Arched Panel", category: "Decor", size: "W150", material: "Jati", dims: [65, 150, 2], idDealer: [1, 2], idAsk: [2, 4], idNew: [0.8, 2], abSold: [150, 400], abAsk: [400, 1000], abNew: [40, 150] }),
  p({ name: "Ukiran Palang Pintu Cat Kuno", nameEn: "Carved Overdoor Lintel, Old Paint", category: "Decor", size: "W216", material: "Albacia", dims: [70, 216, 3], idDealer: [0.8, 2], idAsk: [1.5, 4], idNew: [0.5, 2], abSold: [100, 300], abAsk: [250, 600], abNew: [30, 100] }),
  p({ name: "Ukiran Palang Pintu Motif Garuda", nameEn: "Carved Lintel, Garuda Motif", category: "Decor", size: "W200", material: "Albacia", dims: [58, 200, 3], idDealer: [0.8, 2], idAsk: [1.5, 4], idNew: [0.5, 2], abSold: [100, 400], abAsk: [300, 800], abNew: [40, 150] }),
  p({ name: "Tempat Tissue Kayu Ukir", nameEn: "Carved Wooden Tissue Box", category: "Decor", size: "H10 (tiny)", material: "Teak", dims: [10, 30, 10], idDealer: [0.05, 0.15], idAsk: [0.1, 0.3], idNew: [0.05, 0.15], abSold: [15, 50], abAsk: [30, 80], abNew: [10, 30] }),
  p({ name: "Lukisan Relief Bali Panjang", nameEn: "Long Balinese Relief Wall Panel", category: "Art", size: "Panel", material: "Wood", dims: [60, 180, 4], idDealer: [1.5, 4], idAsk: [3, 8], idNew: [1, 3], abSold: [200, 600], abAsk: [500, 1500], abNew: [50, 200] }),
];

export const PIECE_CATEGORIES = [
  "Seating",
  "Tables",
  "Cabinets & Storage",
  "Decor",
  "Art",
] as const;

const askMid = (piece: PieceRow): number => (piece.idAsk[0] + piece.idAsk[1]) / 2;
const abAskMid = (piece: PieceRow): number => (piece.abAsk[0] + piece.abAsk[1]) / 2;

/** Abroad ask midpoint ÷ m³ — the ship-only-above-$500/m³ rule. */
export function shipWorthy(piece: PieceRow): boolean {
  return piece.m3 > 0 && abAskMid(piece) / piece.m3 >= SHIP_WORTH_USD_PER_M3;
}

export const TOTALS = {
  /** Sum of Indonesian ask midpoints, Rp juta (antique scenario). */
  idAsk: Math.round(PIECES.reduce((sum, piece) => sum + askMid(piece), 0) * 10) / 10,
  /** Sum of abroad ask midpoints, USD (antique scenario). */
  abAsk: Math.round(PIECES.reduce((sum, piece) => sum + abAskMid(piece), 0)),
  /** Sum of Indonesian dealer-buyout midpoints, Rp juta. */
  idDealer: Math.round(PIECES.reduce((sum, piece) => sum + (piece.idDealer[0] + piece.idDealer[1]) / 2, 0) * 10) / 10,
  /** Sum of abroad auction/sold midpoints, USD. */
  abSold: Math.round(PIECES.reduce((sum, piece) => sum + (piece.abSold[0] + piece.abSold[1]) / 2, 0)),
  pieces: PIECES.length,
};

export type VenueKind = "Shop" | "Market" | "Online" | "Event" | "Auction";

export type Venue = {
  name: string;
  kind: VenueKind;
  area: string;
  deal: string;
  /** Fit for this collection's colonial teak/marble furniture: ●●● strong, ●●○ partial, ●○○ marginal. */
  fit: string;
  specialty: string;
  contact: string;
  evidence: string;
};

// Deep-dive census 2026-11-05: all 22 Bandung-area venues verified alive
// 2023–2026 (none of the six original seeds died), plus the 3 Jakarta auction
// houses. Full per-venue notes + source URLs in the deep-dive md §1.
export const VENUE_CENSUS: Venue[] = [
  // — Shops & galleries —
  { name: "Warjo Antik / Shafira Antique Gallery", kind: "Shop", area: "Jl. Baladewa 1F, Pajajaran", deal: "JUAL BELI (own IG bio — the only venue advertising buyout)", fit: "●●●", specialty: "Colonial wardrobes, camphor chests, teak/sonokeling", contact: "IG @warjoantik70 · WA 0812-2375-838", evidence: "IG live 916 posts, 2026-11-05" },
  { name: "372kayu", kind: "Shop", area: "Jl. Karangsari 21, Pasteur", deal: "Buyout (ESTIMATE — reclaimed-teak model)", fit: "●●●", specialty: "Old teak, 1950s pieces — best bulk fit. CAUTION: IG @372kayu was hacked → use WA", contact: "WA 0856-2405-0535 · IG @372kayu_official", evidence: "IG live (13K), bufet jengki Rp2.9 jt sold out" },
  { name: "Elyo Furniture (ex-Mebel Benyamin, since 1996)", kind: "Shop", area: "Jl. Dr. Junjunan Dalam 1 No. 17", deal: "UNKNOWN — ask jual-beli vs titip", fit: "●●●", specialty: "Used-teak specialist + repair; free delivery >Rp2 jt", contact: "WA 0822-9562-4332 · elyofurniture.com", evidence: "Own site fetched 2026-11-05" },
  { name: "Bandung Antik 'The Woodstore'", kind: "Shop", area: "Jl. Surya Sumantri 32 (+ Padalarang workshop)", deal: "UNKNOWN — has a REFINISHING service", fit: "●●○", specialty: "Restore gilt carving / marble tops before sale", contact: "WA 0812-8000-2800 · bandungantik.id", evidence: "Own site fetched 2026-11-05" },
  { name: "Garasi Opa", kind: "Shop", area: "Jl. Hegarmanah 52, Dago (behind Kineruku)", deal: "UNKNOWN", fit: "●○○", specialty: "Now VINYL/collectibles-led (Kontan Jun 2025) — still stocks wall clocks → regulator clock candidate", contact: "IG/FB @garasiopa · WA 0812-2122-1926", evidence: "Kontan 28 Jun 2025; Tripadvisor 4.5/5" },
  { name: "Antique Asep", kind: "Shop", area: "Jl. Astana Anyar 342", deal: "UNKNOWN", fit: "●○○", specialty: "Metal antiques, keris, clocks — verify on arrival", contact: "Walk-in 08–15 (no public phone)", evidence: "Last dated coverage 31 Dec 2023 — no post-2024 evidence" },
  // — Outer ring (2026-11-06 track: furniture RECEIVERS only; Cimahi/KBB/Jatinangor found none) —
  { name: "Toko Mebel Bekas Parakan / Rangkas Meubeul", kind: "Shop", area: "Jl. Parakan Saat 50, Antapani Tengah (outer ring)", deal: "JUAL BELI + sewa ('Terima Jual Beli Sewa Meubel Bekas')", fit: "●●●", specialty: "Carved teak-rattan guest sets, bufet jati ukir klasik, oval tables — direct colonial fit; regular 'terjual' posts", contact: "WA 0821-2020-0070 · IG @rangkasmeubelbekas · TikTok @parakanrangkas", evidence: "Linktree Feb 2025 + live IG/TikTok/OLX, seen 2026-11-06" },
  { name: "Lucky Mebeul", kind: "Shop", area: "Taman Kopo Indah 1 Blok G-25, Margaasih (Kab. Bandung south)", deal: "Jual beli barang bekas ('terima jual beli barang') — phone-verify first", fit: "●●○", specialty: "Used teak (sofa set + table Rp 2.1 jt); antik/colonial fit unproven", contact: "Walk-in (no public phone found)", evidence: "Single-snippet post + 2 corroborating results, seen 2026-11-06" },
  // — Markets —
  { name: "Pasar Antik Cikapundung", kind: "Market", area: "Lantai 3, Jl. ABC No. 1, Braga", deal: "Per-kiosk (independent stalls)", fit: "●●○", specialty: "Wall clocks + vintage furniture among ~124 kiosks; open ~12–21, bring cash", contact: "Walk-in", evidence: "Kompas TV 27 Aug 2025 · Ayo Bandung 19 Nov 2025" },
  { name: "Pasar Nostalgia Batununggal", kind: "Market", area: "Blok BII/19, Batununggal Indah", deal: "UNKNOWN", fit: "●●●", specialty: "The clean, furniture-friendly market: wooden chairs + dining tables; hosts collector fairs", contact: "IG @pasar_nostalgia", evidence: "Kumparan Apr 2024 · Antara 14 Jun 2025" },
  { name: "Pasar Loak Astana Anyar", kind: "Market", area: "Jl. Astana Anyar → Pajagalan", deal: "Jual beli (street vendors)", fit: "●●○", specialty: "Busiest loak row — meet furniture resellers face to face", contact: "Walk-in", evidence: "Antara 14 Jun 2025 · active FB vlogs" },
  { name: "Pasar Loak Jalan Suryani", kind: "Market", area: "Jl. Suryani 3–13, Babakan Ciparay", deal: "Jual beli (street vendors)", fit: "●●○", specialty: "Cheapest loak market — furniture + wall clocks; filler pieces only", contact: "Walk-in", evidence: "Hops.id · Desk Jabar (Pikiran Rakyat)" },
  { name: "Pasar Loak Cihapit", kind: "Market", area: "Jl. Cihapit 32 → Jl. Bengawan", deal: "Jual beli (street vendors)", fit: "●○○", specialty: "Oldest loak (since 1945); vehicle/cameras/books-led", contact: "Walk-in", evidence: "cove 19 Dec 2023 · Antara 14 Jun 2025" },
  { name: "Pasar Lilin Tegalega", kind: "Market", area: "Tegalega (evenings)", deal: "Jual beli (street vendors)", fit: "●○○", specialty: "Night market with 'perabot rumah tangga antik'", contact: "Walk-in", evidence: "Antara 14 Jun 2025" },
  { name: "Pasar Loak Dewi Sartika", kind: "Market", area: "Jl. R. Dewi Sartika, Regol", deal: "Jual beli (street vendors)", fit: "●○○", specialty: "Books/media-led — completeness only", contact: "Walk-in", evidence: "Antara 14 Jun 2025 · cove" },
  { name: "Pasar Loak Jatayu", kind: "Market", area: "Jl. Komodor Utara Supadio, Cicendo", deal: "Jual beli (street vendors)", fit: "●○○", specialty: "Automotive-led — completeness only", contact: "Walk-in", evidence: "Antara 14 Jun 2025 · cove" },
  // — Online —
  { name: "FB group 'JUAL BELI BARANG ANTIK & KUNO BARAYA BANDUNG'", kind: "Online", area: "Facebook (ID 504864486304172)", deal: "Direct to collectors/dealers (C2C)", fit: "●●●", specialty: "Colonial teak traded actively mid-2026; post in sibling groups too", contact: "Facebook groups", evidence: "Indexed posts ~13–15 wks old, seen 2026-11-05" },
  { name: "FB group 'Jual beli barang bekas, antik dan jadul Bandung'", kind: "Online", area: "Facebook (Bandung)", deal: "Direct to collectors/dealers (C2C)", fit: "●●○", specialty: "Mixed secondhand + antik, jati furniture posts", contact: "Facebook groups", evidence: "Live group page 2026-11-05" },
  { name: "FB group 'Terima jual/beli barang antik & kayu bekas jati + jasa bongkar rumah'", kind: "Online", area: "Facebook (ID 2392272477580118, nationwide pool)", deal: "Buyer pool — the group name itself states TERIMA antik + jati lawas", fit: "●●○", specialty: "Buyers hunting soko/kusen/grobog jati kuno; zero-fee; house-clearance service on offer", contact: "Facebook groups", evidence: "Buyer posts seen 2026-11-06" },
  { name: "Jam Retro Bandoeng (clock specialist, 'Malik')", kind: "Online", area: "Bandung (IG-first)", deal: "Jual beli second (ESTIMATE)", fit: "●●○", specialty: "Antique/vintage clocks — regulator clock lead", contact: "IG @jam.retro.bandoeng · Tokopedia", evidence: "IG 11K + Tokopedia store live 2026-11-05" },
  { name: "IG @antikbandung ('Bandung Antique Archaeology')", kind: "Online", area: "Bandung (DM sales)", deal: "UNKNOWN (DM)", fit: "●○○", specialty: "Curated antik & vintage objects", contact: "IG DM", evidence: "Single source, live 2026-11-05 — zero cost to try" },
  { name: "Toko Barandung (Tokopedia)", kind: "Online", area: "Bandung (online)", deal: "Marketplace store", fit: "●○○", specialty: "Small antiques Rp45k–700k — low furniture fit", contact: "tokopedia.com/barandung", evidence: "Store live 2026-11-05" },
  // — Events —
  { name: "Bandung Vintage Market Vol 5", kind: "Event", area: "Serhaya Hall, Gedung Pos, Jl. Asia Afrika", deal: "Stall rental — sell direct to collectors", fit: "●●○", specialty: "30 May–1 Jun 2026 — hero pieces in front of collectors", contact: "IG @bandung.vintage.market", evidence: "Pikiran Rakyat/katativi 2026" },
  { name: "Antik Cantik Market @ Ruang Putih", kind: "Event", area: "Jl. Bungur No. 37", deal: "Stall/curated (monthly)", fit: "●○○", specialty: "Curated antik & retro — vinyl/print-led", contact: "FB Ruang Putih Bandung", evidence: "Vol 3: 20–21 Sep 2025 (official FB)" },
  { name: "Pasar Barang Jadul @ Hapeworld", kind: "Event", area: "Basement, Jl. A. Yani Km 2", deal: "Pop-up market", fit: "●○○", specialty: "Nostalgia jadul mix — check if the run repeats", contact: "Hapeworld FB", evidence: "Run 24 Oct–28 Nov 2025 (single source)" },
  // — Auctions (Jakarta — no Bandung antiques auctioneer exists) —
  { name: "Sidharta Auctioneer", kind: "Auction", area: "Jakarta (accepts regional)", deal: "Consignment auction — seller % negotiated (22% buyer premium published)", fit: "●●○", specialty: "Javanese antique furniture — 5 sales in 2025, 'Collectibles & Future Vintage' active", contact: "sidharta-auctioneer.com · +62 21 727 883 66", evidence: "2025–2026 catalogs" },
  { name: "Balai Lelang Indonesia (Balindo)", kind: "Auction", area: "Jakarta", deal: "Consignment auction — negotiated", fit: "●○○", specialty: "Assets/vehicles-led since 2025 — antiques a legacy category", contact: "balindo.com", evidence: "App updated 15 Feb 2025" },
  { name: "Legoas", kind: "Auction", area: "Jakarta (online)", deal: "Consignment auction — negotiated", fit: "●○○", specialty: "Fine-art/antiques arm (ZENONE app) but publicly automotive — verify catalog first", contact: "legoas.co.id", evidence: "DJKN-licensed; Nov 2025 event" },
];

// Deep-dive 2026-11-05: how the Bandung antik trade actually transacts.
export const DEAL_MECHANICS: { label: string; value: string }[] = [
  { label: "Titip-jual (consignment)", value: "Norm ~10–25% commission (4 sources) but NO Bandung antiques dealer publishes a rate — the trade prefers outright buy; pay arrives 1–2 months after sale; get a written MoU" },
  { label: "Jual-beli (outright buyout)", value: "Dealer target margin ~30% (documented) → first offers land at 30–50% of private-sale ask. Treat quotes as the FLOOR; three minimum" },
  { label: "Borongan (house clearance)", value: "RESCUE PRICING: real lots closed at Rp2 jt for a whole teak set — est. 20–40% of the piece-by-piece sum. Never let a dealer price the whole house as one number" },
  { label: "Payment", value: "Cash on pickup, counted in full BEFORE the truck loads; Shopee COD caps at Rp 5 jt so big pieces go WhatsApp + transfer — verify in YOUR banking app, never a screenshot" },
  { label: "Their margin, your push-back", value: "Mid-range pieces flip at 2–4× after restore; dealers feed a Jalan Surabaya market down 20–30% (CNBC Jul 2025) — a dealer with a TikTok Live channel moves stock faster and can pay more" },
];

// Deep-dive 2026-11-05: seller-side scams, all documented with sources in the md.
export const SELLER_SAFETY: { risk: string; rule: string }[] = [
  { risk: "Fake transfer proof (Bank Mandiri advisory)", rule: "Confirm in YOUR banking app — never a screenshot or SMS — before goods leave" },
  { risk: "DP + fake courier / add-on fees", rule: "No truck loads before full payment; ignore 'insurance/shipping' top-ups" },
  { risk: "Triangle scam ('my friend will pay')", rule: "Deal only with the person in front of you" },
  { risk: "'Biaya penjemputan' fake collectors", rule: "Never pay anything to sell — admin/pickup fees = scam" },
  { risk: "Titip/consignment scams (Rp 181 jt case)", rule: "Consign only with a signed MoU: item list, commission %, payout schedule" },
  { risk: "Platform escape (WA mid-deal forfeits escrow)", rule: "Above Rp 5 jt escrow is impossible anyway — the payment discipline above is your escrow" },
];

// Deep-dive 2026-11-05: dated 2023–2026 signals (full URLs in the deep-dive md).
export const MARKET_WATCH: { date: string; signal: string; soWhat: string }[] = [
  { date: "Mar 2024", signal: "Top IG antik dealers clear Rp 50–150 jt/month (Hypeabis)", soWhat: "Online-first dealers have margin — push them hardest" },
  { date: "2024", signal: "62% of Gen Z shop via live; Bandung's Pasar Gedebage sellers adopt TikTok Live (Jakpat; 2025 study)", soWhat: "Prefer dealers who sell on IG/TikTok Live" },
  { date: "Jun–Oct 2025", signal: "Gen Z barang-lawas demand confirmed by 6+ sources (Kontan, RRI, Mojok, DW…)", soWhat: "Demand tailwind — but vinyl/cameras-led, not big furniture" },
  { date: "Jul 2025", signal: "Jalan Surabaya (the dealers' resale hub) revenue −20–30% (CNBC)", soWhat: "Dealers will lowball — name this number back at them" },
  { date: "Dec 2025", signal: "Field prices at Jalan Surabaya: wayang ±Rp300k, guci Rp700k–1 jt (Kumparan on-site)", soWhat: "Small decor is near-scrap at markets — don't haul the tail" },
  { date: "May 2026", signal: "Knight Frank luxury index −0.4% in 2025 (via CNBC)", soWhat: "No 'antique appreciation' windfall — sell on story, not age alone" },
  { date: "Dec 2025", signal: "Braga–Asia Afrika Christmas footfall +30% yoy; city visits 8.79M/yr, above 2019", soWhat: "Braga-area venues have buyers' attention right now" },
  { date: "May–Jun 2026", signal: "Bandung Vintage Market Vol 5, Gedung Pos, 30 May–1 Jun 2026", soWhat: "A stall = direct-to-collector weekend for the hero pieces" },
];

// Deep-dive 2026-11-05: condensed price evidence (31 of the 74 dated rows in
// the deep-dive md — Bandung rows first). Marketplace pages hide original
// listing dates, so all asks were captured on PRICE_EVIDENCE_DATE.
export const PRICE_EVIDENCE_DATE = "2026-11-05";

export const PRICE_EVIDENCE: { item: string; where: string; price: string; note?: string }[] = [
  // Seating
  { item: "Kursi jengki klasik antik (per chair)", where: "OLX Bandung Kota", price: "Rp 1.5 jt" },
  { item: "2 kursi sedanan antik + meja jati", where: "OLX Bandung (Batununggal)", price: "Rp 2.4 jt" },
  { item: "Set kursi rotan jati 3-1-1-1 + meja", where: "OLX Bandung Kota", price: "Rp 6 jt" },
  { item: "Kursi tamu jati tua ukir ('nett')", where: "FB Marketplace Kab. Bandung", price: "Rp 7 jt" },
  { item: "Sofa ukir kolonial jati", where: "Tokopedia", price: "Rp 7.3 jt" },
  // Tables
  { item: "Meja makan marmer kaki jati antik", where: "OLX Bekasi (regional ref)", price: "Rp 4 jt" },
  { item: "Meja marmer jati tua preloved", where: "Tokopedia", price: "Rp 5.1 jt" },
  { item: "Meja sudut marmer hijau d.50", where: "Tokopedia / OLX Jaksel", price: "Rp 1.65–2.5 jt" },
  { item: "Meja sudut marmer (collector grade)", where: "Tokopedia", price: "Rp 7.5–12 jt", note: "translucent-marble premium" },
  // Cabinets
  { item: "Lemari jati tua marmer dressoir", where: "OLX Kab. Bandung", price: "~Rp 5 jt" },
  { item: "Lemari antik full jati kuno", where: "OLX Bandung (Lengkong)", price: "Rp 3.45 jt" },
  { item: "Lemari bufet antik (worn floor)", where: "OLX Kab. Bandung", price: "Rp 350 rb" },
  { item: "Lemari 'Hara Super Kolektor' (top claim)", where: "OLX Bandung Kota", price: "Rp 30 jt" },
  { item: "Lemari pajangan full jati (13.85 jt tier)", where: "Tokopedia", price: "Rp 13.85 jt" },
  { item: "Lemari vintage era kolonial marmer ±180 cm", where: "Carousell", price: "Rp 2.25 jt" },
  { item: "Lemari jati kuno full ukir Madura 110×54×180", where: "FB Marketplace Bekasi", price: "Rp 2.75 jt" },
  { item: "Lemari kaca jati kaki lengkung (oval class)", where: "Furnibel (retail)", price: "Rp 6.1 jt" },
  // Peti / chest
  { item: "Peti kayu jati antik (small)", where: "Tokopedia", price: "Rp 600 rb" },
  { item: "Peti jati lawas model antik", where: "Tokopedia", price: "Rp 3.25 jt" },
  { item: "Peti antik kuno jati tua (collector)", where: "OLX", price: "Rp 16.5 jt" },
  // Clocks
  { item: "Jam bandul antik 1920-an", where: "OLX", price: "Rp 1.5 jt" },
  { item: "Jam lemari Jerman original (regulator class)", where: "FB antik group", price: "Rp 4.99 jt", note: "seller quotes pasaran Rp 7–8 jt — live ask-vs-pasaran spread" },
  { item: "Jam antik rare collector (Dutch)", where: "OLX Bekasi Barat", price: "Rp 40 jt" },
  { item: "Jam regulator repro Mirado (the floor)", where: "Tokopedia", price: "~Rp 353 rb", note: "what a NON-antique regulator costs — the honest floor" },
  // Panels / divider
  { item: "Gebyok full ukir relief wayang", where: "Tokopedia (Gebyok Ukir Antik)", price: "Rp 4.5–4.8 jt" },
  { item: "Gebyok relief gunungan 2×2.5 m", where: "Lazada", price: "Rp 6.5 jt" },
  { item: "Sketsel jati ukir lawas 178×170", where: "Tokopedia (Gudang Vintage)", price: "Rp 1.25–1.45 jt" },
  { item: "Partisi/sekat jati ukir 3 lembar (lawas)", where: "OLX Bekasi", price: "Rp 3.5–3.75 jt" },
  // Hall-stand class
  { item: "Meja rias cermin jati + marmer (hall-stand class)", where: "Tokopedia", price: "Rp 4 jt" },
  // Borongan floors — why the whole house must never be one number
  { item: "BORONGAN: whole teak set + lemari + kaca hias", where: "FB group (pindah rumah)", price: "Rp 2 jt ALL-IN", note: "rescue pricing — est. 20–40% of piece-sum" },
  { item: "BORONGAN: preloved antik lot", where: "FB group (Jatiasih)", price: "Rp 675 rb ALL-IN" },
];

// Deep-dive 2026-11-05: the seven-step selling sequence (md §9).
export const NEGOTIATION_PLAYBOOK: string[] = [
  "SEQUENCE: photos + measurements to 3–5 dealers first (Warjo, Elyo, 372kayu via WA, The Woodstore, Jam Retro for the clock) → collect buyout offers → only then list mid-range pieces at ask on FB/OLX.",
  "NEVER one number for the house: borongan = 20–40% of the piece-sum (documented lots) — star pieces never enter a borongan.",
  "ASK every dealer two questions: 'Where do you re-sell — Cikapundung, Jalan Surabaya, IG/TikTok?' and 'What's your commission if I titip instead?' Their answers price THEM.",
  "ANCHOR with the market: 'Jalan Surabaya omzet −30% (CNBC Jul 2025)' — their upstream is weak, so a lowball offer is their problem, not your price.",
  "CLOCK PATH: Garasi Opa / Jam Retro Bandoeng / FB 'Antik - Hobi - Koleksi - Lawas' — auctions don't want it (no hammer record exists).",
  "TIMING: late-month (gajian) and pre-event weeks — before Bandung Vintage Market Vol 5 (30 May–1 Jun 2026) dealers hunt stock.",
  "EXPORT PIECES: start the BPCB Jabar letter early — single-use per trip, inspected, and enforcement is at an all-time high (Bea Cukai: 115 actions Jun 2025–May 2026).",
];

// Deep-dive 2026-11-05: Nov-4-era claims re-checked against 2025–2026 evidence.
export const VERIFICATION_CHECKLIST: { claim: string; verdict: string }[] = [
  { claim: "Warjo Antik address & contact", verdict: "STILL TRUE — own IG + directory match; no post-2024 media but IG live (916 posts)" },
  { claim: "Garasi Opa = colonial vintage shop", verdict: "CHANGED → vinyl/collectibles-led (Kontan 28 Jun 2025); clocks/curios remain" },
  { claim: "372kayu contact", verdict: "STILL TRUE + IG HACKED → @372kayu_official / WA 0856-2405-0535" },
  { claim: "Antique Asep, Astana Anyar 342", verdict: "no post-2024 evidence — verify by visit (street row IS active)" },
  { claim: "Pasar Cikapundung operating", verdict: "STILL TRUE — thriving (Kompas TV Aug 2025, Ayo Bandung Nov 2025); no relocation news" },
  { claim: "Sidharta / Larasati / Balindo / Legoas operating", verdict: "STILL TRUE (2025–2026 schedules); Balindo assets-led, Legoas verify catalog" },
  { claim: "No Bandung antiques auction house", verdict: "STILL TRUE (absence, medium confidence — JBA/IBID/DJKN sell vehicles/assets)" },
  { claim: "Consignment ~20% / auction seller 10–25%", verdict: "STILL TRUE as generic norms (10–25%); antiques-specific rates unpublished — ESTIMATE" },
  { claim: "Gen Z demand rising", verdict: "CONFIRMED & STRENGTHENED (6+ sources) — but vinyl/cameras-led, not big furniture" },
  { claim: "All five seed venue addresses", verdict: "STILL TRUE — all check out" },
  { claim: "Dealer pays ~40–50% of ask", verdict: "STILL TRUE, SHARPENED → first offers 30–50% of private ask; ~30% dealer margin documented" },
  { claim: "US tariff ~19% only", verdict: "CHANGED → + Section 232 (25% upholstered / 10% timber) since 14 Oct 2025" },
];

export type Channel = { rank: number; name: string; type: string; fee: string; bestFor: string };

export const ID_CHANNELS: Channel[] = [
  { rank: 1, name: "Instagram dealers + WhatsApp status (@klasikantik_galery 51K, @realantik_grandantik 39K, @warjoantik70)", type: "Online", fee: "0% (margin built into buyout)", bestFor: "Gilt cabinets, carved panels, display cabinets — dealers buy LOTS and arrange pickup; prefer ones selling on TikTok Live (they can pay more)" },
  { rank: 2, name: "Facebook Marketplace + 'barang lawas' groups", type: "Online", fee: "Free", bestFor: "Armchairs, marble tables, divider — Bandung buyers self-collect" },
  { rank: 3, name: "Sidharta Auctioneer (Jakarta)", type: "Offline", fee: "~10–25%", bestFor: "The 5–8 HERO pieces: regulator clock, gilt cabinets, fine lintels" },
  { rank: 4, name: "Tokopedia (+ TikTok Shop)", type: "Online", fee: "Up to 10%", bestFor: "Mirrors, small tables, chairs" },
  { rank: 5, name: "Dealer walk-ins (Bandung + Jalan Surabaya, Menteng)", type: "Offline", fee: "0 fee, instant cash — but ~40–60% of retail", bestFor: "Everything mid-range; Jalan Surabaya dealer revenue −20–30% (CNBC Jul 2025) — their weakness, your warning" },
  { rank: 6, name: "Shopee", type: "Online", fee: "4.25–8%", bestFor: "Lighter decor only — heavy furniture logistics eat margins" },
  { rank: 7, name: "Carousell Indonesia", type: "Online", fee: "Free", bestFor: "Collector niche: clock, vitrine" },
  { rank: 8, name: "Larasati auction", type: "Offline", fee: "Consignment + 1% insurance + 5% unsold fee; pays ~35 working days", bestFor: "Art-adjacent pieces; confirm furniture acceptance first" },
  { rank: 9, name: "Pasar Antik Cikapundung / Pasar Seni", type: "Offline", fee: "Free", bestFor: "Small panels to dealers" },
  { rank: 10, name: "Antique bazaars (Pasar Santa-style)", type: "Offline", fee: "Stall rental", bestFor: "Signature pieces, sporadic" },
];

export type Destination = {
  rank: number;
  country: string;
  demand: string;
  priceLevel: string;
  friction: string;
  shipping: string;
};

export const DESTINATIONS: Destination[] = [
  { rank: 1, country: "USA", demand: "Large Dutch-Colonial market (1stDibs 337+, Chairish)", priceLevel: "HIGHEST — avg ~$3,868/piece; cabinets $1,800–4,500", friction: "0% base duty BUT 19% reciprocal tariff (Jul 2025) + Section 232 since 14 Oct 2025: 25% upholstered furniture / 10% timber (step-ups delayed to 2027) — buyer's cost", shipping: "LCL $150–350/m³; all-in often 1.5–2×" },
  { rank: 2, country: "Netherlands", demand: "Deepest affinity — ~1.5M Indo-heritage Dutch; Venduehuis, Catawiki weekly", priceLevel: "Good retail; secondhand oversupplied (Marktplaats ~€337)", friction: "Duty ~0%; 21% import VAT (100-yr cultural rate N/A)", shipping: "Cheapest lane ~$170/m³" },
  { rank: 3, country: "UK", demand: "Strong 'colonial style' trade, generalists", priceLevel: "Good, slightly under US", friction: "~0–5.6% duty; 20% VAT (5% only for 100+ yr)", shipping: "~$170–220/m³" },
  { rank: 4, country: "Australia", demand: "Indo-Dutch diaspora (Melb/Syd); healthy vintage-teak scene", priceLevel: "Mid-to-good", friction: "0% duty under IA-CEPA (+Cert. of Origin); 10% GST; timber biosecurity", shipping: "~$100–200/m³ + treatment" },
  { rank: 5, country: "Singapore", demand: "Expat colonial niche (Past Perfect gallery)", priceLevel: "Low-mid; premiums for exceptional restorations", friction: "0% duty; 9% GST", shipping: "~$80–150/m³" },
  { rank: 6, country: "Belgium", demand: "Flanders Indo community — NL-market extension", priceLevel: "Mid", friction: "21% VAT", shipping: "~$170/m³" },
  { rank: 7, country: "Hong Kong", demand: "Zero-tax hub; colonial teak fringe vs Chinese art", priceLevel: "Mid", friction: "0% duty, 0% GST", shipping: "~$100–180/m³" },
  { rank: 8, country: "Germany", demand: "Tribal-art auctions (Zemanek); furniture niche", priceLevel: "Mid", friction: "19% VAT", shipping: "~$170–220/m³" },
];

export const ADJUSTER: { finding: string; adjustment: string }[] = [
  { finding: "Original glass / rattan / working clock movement", adjustment: "+10–25% — becomes collectable" },
  { finding: "Original politur finish + intact gilding", adjustment: "Up to 2× vs stripped/repainted" },
  { finding: "Genuinely old translucent marble ('tembus cahaya')", adjustment: "Rp 4 jt → Rp 25 jt jumps documented" },
  { finding: "Reupholstered (fabric replaced)", adjustment: "−20–30% for purists" },
  { finding: "Stripped / repainted wood", adjustment: "−30–50% (kills the antique premium)" },
  { finding: "Cracks, woodworm, loose joints, chipped marble", adjustment: "−20–50%" },
  { finding: "Age cannot be documented", adjustment: "Price at the NEW-BUILD column — the honest floor" },
];

/** What moves the price — the research's levers, verbatim findings (deep-dive additions marked). */
export const PRICE_LEVERS: string[] = [
  "The story is worth 3–5× abroad — 'Dutch colonial estate provenance' unlocks dealer-ask prices; undocumented pieces compete with Jepara new-builds.",
  "Genuinely old translucent marble jumps Rp 4 jt → Rp 25 jt in Indonesia; marble adds 30–50% to abroad asks but 40–80 kg per m³ of freight.",
  "Intact gilding + original politur finish can double the price vs stripped/repainted pieces.",
  "Size and carving density scale steeply — crown-top Madura cabinets and gebyok panels price at multiples of plain pieces.",
  "Original parts & matched sets (Indische sets of 6 sell Rp 38–45 jt) beat restored singles.",
  "DEEP DIVE: dealer first offers land at 30–50% of private-sale ask (their ~30% margin is documented) — collect three buyout quotes before naming any number.",
  "DEEP DIVE: asks stayed sticky 2023–2026 but dealer buy-side softened ~10–30% (ESTIMATE from −20–30% resale-hub revenue) — patience is worth more in 2026 than in 2023.",
  "DEEP DIVE: borongan house-clearance = rescue pricing (20–40% of the piece-sum, real lots cited) — star pieces never enter a bundle.",
];
