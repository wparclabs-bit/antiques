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

export type BandungPlace = {
  name: string;
  area: string;
  deal: string;
  fee: string;
  specialty: string;
  contact: string;
};

// Deep-dive census 2026-11-05: 22 venues verified alive 2023–2026; the
// strongest furniture fits below. All six original seeds still check out.
export const BANDUNG_PLACES: BandungPlace[] = [
  { name: "Warjo Antik / Shafira Antique Gallery", area: "Jl. Baladewa 1F, Pajajaran", deal: "JUAL BELI (own IG bio — the only venue advertising buyout)", fee: "Not published — expect ~30–50% below retail", specialty: "Colonial wardrobes, camphor chests, teak/sonokeling", contact: "IG @warjoantik70 · WA 0812-2375-838" },
  { name: "372kayu", area: "Jl. Karangsari 21, Pasteur", deal: "Buyout (ESTIMATE — reclaimed-teak model)", fee: "Not published", specialty: "Old teak, 1950s pieces — best bulk fit. CAUTION: IG @372kayu was hacked → use WA", contact: "WA 0856-2405-0535 · IG @372kayu_official" },
  { name: "Elyo Furniture (ex-Mebel Benyamin, since 1996)", area: "Jl. Dr. Junjunan Dalam 1 No. 17", deal: "UNKNOWN — ask jual-beli vs titip", fee: "Not published", specialty: "Used-teak specialist + repair; free delivery >Rp2 jt", contact: "WA 0822-9562-4332 · elyofurniture.com" },
  { name: "Bandung Antik 'The Woodstore'", area: "Jl. Surya Sumantri 32 (+ Padalarang workshop)", deal: "UNKNOWN — has a REFINISHING service", fee: "Service quote", specialty: "Restore gilt carving / marble tops before sale", contact: "WA 0812-8000-2800 · bandungantik.id" },
  { name: "Pasar Barang Antik Cikapundung", area: "Lantai 3, Jl. ABC No. 1, Braga", deal: "Per-kiosk (independent stalls)", fee: "~10–25% norm if titip (ESTIMATE, unpublished)", specialty: "Wall clocks + vintage furniture among ~124 kiosks; open ~12–21, bring cash", contact: "Walk-in" },
  { name: "Pasar Nostalgia Batununggal", area: "Blok BII/19, Batununggal Indah", deal: "UNKNOWN", fee: "Not published", specialty: "The clean, furniture-friendly market: wooden chairs + dining tables; hosts collector fairs", contact: "IG @pasar_nostalgia" },
  { name: "Pasar Loak Astana Anyar", area: "Jl. Astana Anyar → Pajagalan", deal: "Jual beli (street vendors)", fee: "None — bargain hard", specialty: "Busiest loak row — meet furniture resellers face to face", contact: "Walk-in" },
  { name: "Pasar Loak Jalan Suryani", area: "Jl. Suryani 3–13, Babakan Ciparay", deal: "Jual beli (street vendors)", fee: "None", specialty: "Cheapest loak market — furniture + wall clocks; filler pieces only", contact: "Walk-in" },
  { name: "Garasi Opa", area: "Jl. Hegarmanah 52, Dago (behind Kineruku)", deal: "UNKNOWN", fee: "Not published", specialty: "Now VINYL/collectibles-led (Kontan Jun 2025) — still stocks wall clocks → regulator clock candidate", contact: "IG/FB @garasiopa · WA 0812-2122-1926" },
  { name: "Antique Asep", area: "Jl. Astana Anyar 342", deal: "UNKNOWN", fee: "Not published", specialty: "Metal antiques, keris, clocks — NO post-2024 evidence, verify on arrival", contact: "Walk-in 08–15 (no public phone)" },
  { name: "Jam Retro Bandoeng (clock specialist)", area: "Online (Bandung)", deal: "Jual beli second (ESTIMATE)", fee: "N/A", specialty: "Antique/vintage clocks — regulator clock lead", contact: "IG @jam.retro.bandoeng · Tokopedia" },
  { name: "FB groups — Baraya Bandung antik & kuno (ID 504864486304172)", area: "Online (Bandung)", deal: "Direct to collectors/dealers", fee: "None", specialty: "Colonial teak traded actively mid-2026; post in sibling groups too", contact: "Facebook groups" },
  { name: "Bandung Vintage Market Vol 5 (event)", area: "Serhaya Hall, Gedung Pos, Jl. Asia Afrika", deal: "Stall rental — sell direct to collectors", fee: "Stall fee (ask via IG)", specialty: "30 May–1 Jun 2026 — hero pieces in front of collectors", contact: "IG @bandung.vintage.market" },
  { name: "Sidharta Auctioneer", area: "Jakarta (accepts regional)", deal: "Consignment auction", fee: "Seller % negotiated (22% buyer premium published)", specialty: "Javanese antique furniture — 5 sales in 2025, 'Collectibles & Future Vintage' active", contact: "sidharta-auctioneer.com · +62 21 727 883 66" },
  { name: "Balai Lelang Indonesia (Balindo)", area: "Jakarta", deal: "Consignment auction", fee: "Negotiated", specialty: "Assets/vehicles-led since 2025 — antiques a legacy category", contact: "balindo.com" },
  { name: "Legoas", area: "Jakarta (online auction)", deal: "Consignment auction", fee: "Negotiated", specialty: "Fine-art/antiques arm exists (ZENONE app) but publicly automotive — verify catalog first", contact: "legoas.co.id" },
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
