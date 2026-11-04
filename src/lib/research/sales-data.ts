// The family's sales research (Owner request, 2026-11-04): five research
// tracks distilled into typed data — the /family/research page renders this
// and nothing else, so the page can never leak anything not listed here.
// Research date 2026-11-04; full method + sources in
// .scratch/research/antiques-sales-strategy-bandung-abroad.md.
//
// Units: Indonesian prices in Rp JUTA (millions), abroad in USD.
// Every number is SOURCED (see the md) or an ESTIMATE derived from category
// comparables sized by the piece's own record — market research, not an
// appraisal. Dealer ≈ 40–50% of realistic ask (Indonesian antik-trade norm).

export const RESEARCH_DATE = "2026-11-04";
export const FX_RP_PER_USD = 16000;
export const FREIGHT_USD_PER_M3 = 170; // sea LCL Europe benchmark
// The research rule of thumb: only freight pieces whose abroad value
// exceeds $500 per cubic metre — everything else loses money shipped.
export const SHIP_WORTH_USD_PER_M3 = 500;

export type PieceRow = {
  name: string;
  nameEn: string;
  category: "Seating" | "Tables" | "Cabinets & Storage" | "Decor" | "Art";
  size: string;
  material: string;
  /** Cubic metres estimated from the piece's own recorded dimensions. */
  m3: number;
  /** Indonesian prices, Rp juta. dealer = buyout today; ask = private sale; new = Jepara reproduction floor. */
  idDealer: [number, number];
  idAsk: [number, number];
  idNew: [number, number];
  /** Abroad prices, USD. sold = auction/dealer realized; ask = retail listing; new = export FOB. */
  abSold: [number, number];
  abAsk: [number, number];
  abNew: [number, number];
};

const p = (
  name: string,
  nameEn: string,
  category: PieceRow["category"],
  size: string,
  material: string,
  dims: [number, number, number],
  idDealer: [number, number],
  idAsk: [number, number],
  idNew: [number, number],
  abSold: [number, number],
  abAsk: [number, number],
  abNew: [number, number],
): PieceRow => ({
  name,
  nameEn,
  category,
  size,
  material,
  // True volume at 3 decimals — flat pieces (frames, lintels: 2–4 cm deep)
  // have tiny but non-zero m³, which the freight rule depends on.
  m3: Math.max(0.001, Math.round((dims[0] * dims[1] * dims[2]) / 1000) / 1000),
  idDealer,
  idAsk,
  idNew,
  abSold,
  abAsk,
  abNew,
});

export const PIECES: PieceRow[] = [
  p("Kursi Betawi Bubut Kulit Merah", "Betawi Bobbin Armchair, Leather", "Seating", "H71 · bobbin", "Jati", [71, 61, 65], [1, 2], [2.5, 5], [1.2, 2.5], [400, 900], [2500, 5000], [130, 400]),
  p("Kursi Malas Jati Bubut Kulit Merah", "Bobbin Teak Easy Chair, Leather", "Seating", "H102", "Teak", [102, 65, 90], [0.7, 1.5], [1.5, 3], [1, 2], [300, 700], [1250, 2250], [200, 300]),
  p("Kursi Rendah Ukir Emas Jawa", "Low Javanese Carved Armchair, Gilded", "Seating", "H74 · gilded", "Teak", [74, 60, 45], [1, 2], [2, 5], [1.5, 3], [300, 700], [1000, 2500], [150, 350]),
  p("Kursi Rotan Anyam Jati Tua", "Teak Armchair, Woven Rattan", "Seating", "H93", "Teak+Bamboo", [93, 63, 86], [1, 2], [2.5, 5], [1.2, 2.5], [300, 700], [1000, 2500], [150, 400]),
  p("Sofa Rotan Anyam Kayu Tua", "Two-Seater Rattan Bench", "Seating", "W126", "Jati+Bamboo", [93, 126, 70], [1, 2], [2, 4.5], [1.5, 3], [200, 500], [500, 1200], [150, 400]),
  p("Sofa Rotan Anyam Jati Honey", "Honey Teak Rattan Loveseat", "Seating", "W126", "Jati+Bamboo", [93, 126, 70], [1, 2], [2, 4.5], [1.5, 3], [200, 500], [500, 1200], [150, 400]),
  p("Sofa Ukir Kolonial Kain Salmon", "Carved Colonial Sofa, Salmon", "Seating", "W210", "Jati", [90, 210, 54], [2, 4], [4, 9], [4, 8], [400, 1000], [2000, 6100], [400, 800]),
  p("Meja Bulat Kaki Puntir 2 Tingkat", "Round 2-Tier Table, Bobbin Legs", "Tables", "H61 · 2-tier", "Jati", [61, 55, 55], [1, 2], [2, 4], [1.5, 3.5], [300, 800], [600, 2900], [100, 350]),
  p("Meja Bulat Kaki Lengkung Silang", "Round Table, Curved Cross Legs", "Tables", "H50", "Teak", [50, 60, 60], [1, 2], [2, 4], [1.5, 3.5], [300, 800], [600, 2900], [100, 350]),
  p("Meja Bulat Kaki Bola Batau", "Round Table, Ball-Turned Legs (marble)", "Tables", "H71 · marble", "Teak+Marble", [71, 65, 65], [1.5, 3], [2.5, 6], [1.75, 3], [300, 800], [800, 1800], [120, 350]),
  p("Meja Kopi Bulat Kaki Tebal", "Round Low Coffee Table, Thick Legs", "Tables", "H75", "Jati", [75, 70, 70], [0.8, 1.5], [1.5, 3], [1, 2], [200, 500], [500, 1500], [100, 300]),
  p("Meja Kopi Bali Ukir Segi Enam", "Bali Carved Hexagonal Coffee Table", "Tables", "H43 · hex", "Teak", [43, 82, 82], [1, 2], [2.5, 5], [1.5, 3], [200, 600], [2000, 3900], [80, 250]),
  p("Meja Tamu Ukir Relief Bali", "Carved Coffee Table, Bali Relief", "Tables", "W160", "Teak", [47, 160, 80], [1, 2], [2.5, 5], [1.5, 3], [300, 800], [1500, 3000], [100, 300]),
  p("Meja Bulat Marmer Kaki Ukir", "Round Marble-Top, Carved Pedestal", "Tables", "H40 · marble", "Jati+Marmer", [40, 85, 85], [1.5, 3], [2.5, 6.5], [1.75, 3], [300, 600], [800, 1500], [80, 250]),
  p("Meja Marmer Bulat Kaki Besi", "Round Marble Table, Iron Base", "Tables", "H45 · marble", "Brass+Marble", [45, 40, 40], [1, 2], [1.5, 4], [1, 2], [200, 400], [600, 1000], [80, 200]),
  p("Meja Marmer Kaki Ukir Kolonial", "Marble-Top Table, Carved Base", "Tables", "H75 · marble", "Teak+Marble", [75, 85, 61], [1.5, 3], [2.5, 6.5], [1.75, 3], [300, 600], [800, 1500], [80, 250]),
  p("Meja Sudut Marmer 3 Tingkat", "3-Tier Marble Corner Table", "Tables", "H68 · marble", "Jati+Marmer", [68, 40, 40], [1, 2.5], [2, 5], [1.5, 3], [150, 400], [300, 800], [80, 200]),
  p("Meja Makan Marmer Ukir Kolonial", "Marble-Top Dining Table, Carved", "Tables", "D120 · marble", "Teak+Marble", [75, 120, 120], [3, 6], [6, 12], [4, 8], [800, 1500], [1595, 3000], [150, 400]),
  p("Lemari Hias Jati Kaca Kolonial", "Large Colonial Teak Display Cabinet", "Cabinets & Storage", "H206 W220", "Teak", [206, 220, 58], [8, 12], [18, 25], [2, 5], [1000, 2500], [4000, 12500], [400, 600]),
  p("Lemari Oval Kaca Kaki Lengkung", "Oval Vitrine, Curved Glass", "Cabinets & Storage", "H80", "Jati", [80, 80, 50], [2, 4], [4, 8], [3, 6], [300, 800], [800, 2500], [150, 400]),
  p("Lemari Dinding Ukir Kaca Kisi", "Wall Cabinet, Glass-Grid Doors", "Cabinets & Storage", "H72", "Jati", [72, 70, 25], [1, 2], [2, 4.5], [2, 3.5], [150, 400], [300, 800], [100, 250]),
  p("Lemari Madura Ukir Emas Mahkota", "Madura Gilt Cabinet, Crown Top", "Cabinets & Storage", "H174 · gilt", "Jati", [174, 87, 44], [2, 5], [5, 12], [5.5, 10], [500, 1500], [1500, 4000], [300, 700]),
  p("Lemari Dinding Ukir Emas Hitam", "Black-Gold Carved Wall Cabinet", "Cabinets & Storage", "H60 (small)", "Jati", [60, 40, 15], [0.5, 1], [1, 2], [0.8, 1.5], [100, 300], [200, 500], [60, 150]),
  p("Peti Duduk Ukir Kolonial", "Carved Storage Chest Bench", "Cabinets & Storage", "W98", "Teak", [63, 98, 44], [2, 3.5], [4, 9], [1.2, 3], [250, 500], [500, 1500], [100, 300]),
  p("Bingkai Ukir Bunga Kayu Cokelat", "Carved Floral Picture Frame", "Decor", "H38 (small)", "Teak", [38, 31, 2], [0.2, 0.6], [0.5, 1.5], [0.1, 0.6], [30, 100], [80, 250], [15, 60]),
  p("Bingkai Ukir Besar Mahoni Tua", "Large Carved Frame", "Decor", "H68", "Albacia", [68, 55, 2], [0.3, 0.8], [0.8, 2.8], [0.1, 1], [40, 150], [100, 300], [20, 80]),
  p("Cermin Jendela Madura Ukir Kuno", "Madura Wall Mirror with Shutters", "Decor", "H110", "Jati", [110, 95, 4], [0.8, 2], [1.5, 4], [0.9, 1.9], [150, 400], [400, 975], [33, 80]),
  p("Gantungan Baju Cermin Marmer Kolonial", "Colonial Hall Stand, Mirror+Marble", "Decor", "H197", "Jati", [197, 75, 35], [1.5, 3], [3, 7], [1, 2.5], [200, 500], [400, 900], [100, 250]),
  p("Gantungan Topi Dinding Ukir Jati", "Carved Wall Hat/Coat Rack", "Decor", "W150", "Teak", [70, 150, 20], [0.8, 1.5], [1.5, 3], [0.2, 1], [100, 300], [250, 600], [40, 120]),
  p("Guci Kayu Jati Bubut Besar", "Large Turned Teak Floor Vase", "Decor", "H100", "Teak", [100, 30, 30], [0.3, 0.6], [0.5, 1.5], [0.1, 0.3], [40, 120], [100, 250], [15, 50]),
  p("Jam Dinding Regulator Kolonial", "Colonial Regulator Wall Clock", "Decor", "H90 · clock", "Jati", [90, 40, 20], [1, 3], [2, 10], [0.3, 0.6], [150, 400], [485, 595], [60, 120]),
  p("Jendela Kunci Jati Ukir Kuno", "Carved Teak Shuttered Window (pair)", "Decor", "H130 (pair)", "Teak", [130, 120, 2.5], [1.5, 3], [3, 6], [1, 3], [200, 500], [500, 1200], [60, 180]),
  p("Partisi Ukir Bali 2 Panel", "Carved Bali 2-Panel Room Divider", "Decor", "H180", "Teak", [180, 110, 30], [1, 2], [2, 4], [1.1, 2], [300, 800], [1200, 2800], [150, 400]),
  p("Ukiran Dinding Barong Bali", "Carved Barong Mask Wall Plaque", "Decor", "W95", "Jati", [25, 95, 3], [0.3, 1], [0.6, 3], [0.4, 1.3], [50, 300], [150, 500], [20, 80]),
  p("Ukiran Dinding Perahu Kalimantan", "Kalimantan Carved Boat Wall Panel", "Decor", "W190", "Albacia", [34, 190, 3], [0.8, 2], [1.5, 4], [0.5, 1.5], [100, 300], [250, 765], [30, 100]),
  p("Ukiran Lengkung Kayu Klasik", "Large Carved Arched Panel", "Decor", "W150", "Jati", [65, 150, 2], [1, 2], [2, 4], [0.8, 2], [150, 400], [400, 1000], [40, 150]),
  p("Ukiran Palang Pintu Cat Kuno", "Carved Overdoor Lintel, Old Paint", "Decor", "W216", "Albacia", [70, 216, 3], [0.8, 2], [1.5, 4], [0.5, 2], [100, 300], [250, 600], [30, 100]),
  p("Ukiran Palang Pintu Motif Garuda", "Carved Lintel, Garuda Motif", "Decor", "W200", "Albacia", [58, 200, 3], [0.8, 2], [1.5, 4], [0.5, 2], [100, 400], [300, 800], [40, 150]),
  p("Tempat Tissue Kayu Ukir", "Carved Wooden Tissue Box", "Decor", "H10 (tiny)", "Teak", [10, 30, 10], [0.05, 0.15], [0.1, 0.3], [0.05, 0.15], [15, 50], [30, 80], [10, 30]),
  p("Lukisan Relief Bali Panjang", "Long Balinese Relief Wall Panel", "Art", "Panel", "Wood", [60, 180, 4], [1.5, 4], [3, 8], [1, 3], [200, 600], [500, 1500], [50, 200]),
];

export const PIECE_CATEGORIES = [
  "Seating",
  "Tables",
  "Cabinets & Storage",
  "Decor",
  "Art",
] as const;

/** Abroad ask midpoint ÷ m³ — the ship-only-above-$500/m³ rule. */
export function shipWorthy(piece: PieceRow): boolean {
  const askMid = (piece.abAsk[0] + piece.abAsk[1]) / 2;
  return piece.m3 > 0 && askMid / piece.m3 >= SHIP_WORTH_USD_PER_M3;
}

const askMid = (piece: PieceRow): number => (piece.idAsk[0] + piece.idAsk[1]) / 2;
const abAskMid = (piece: PieceRow): number => (piece.abAsk[0] + piece.abAsk[1]) / 2;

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

export const BANDUNG_PLACES: BandungPlace[] = [
  { name: "Warjo Antik / Shafira Antique Gallery", area: "Jl. Baladewa 1F, Pajajaran", deal: "Buyout (verified)", fee: "Not published — expect ~30–50% below retail", specialty: "Antiques incl. colonial furniture", contact: "IG @warjoantik70 · WA +62 812-2375-838" },
  { name: "Pasar Barang Antik Cikapundung", area: "Jl. ABC / Braga", deal: "Consignment (titip-jual stalls)", fee: "~20–30% (ESTIMATE, negotiated)", specialty: "Teak furniture, wall clocks, colonial collectibles", contact: "Walk-in" },
  { name: "Garasi Opa", area: "Jl. Hegarmanah 52, Dago", deal: "Buyout (ESTIMATE)", fee: "Not published", specialty: "High-aesthetic colonial-era vintage", contact: "FB Garasi Opa · WA +62 812-2122-1926" },
  { name: "372kayu", area: "Jl. Karangsari 21, Pasteur", deal: "Buyout (ESTIMATE)", fee: "Not published", specialty: "Vintage/old-teak, 1950s pieces", contact: "IG @372kayu · WA 0856-2405-0535" },
  { name: "Antique Asep", area: "Jl. Astana Anyar 342", deal: "Buyout (ESTIMATE)", fee: "Not published", specialty: "Metal antiques, keris, clocks, paintings", contact: "Walk-in" },
  { name: "FB groups — Jual Beli Barang Antik & Kuno Baraya Bandung", area: "Online (Bandung)", deal: "Direct to collectors/dealers", fee: "None", specialty: "1920s teak + marble sets traded actively", contact: "Facebook groups" },
  { name: "Sidharta Auctioneer", area: "Jakarta (accepts regional)", deal: "Consignment auction", fee: "~10–25% (ESTIMATE)", specialty: "Javanese antique furniture, 'Tempo Doeloe' sales", contact: "sidharta-auctioneer.com · +62 21 727 883 66" },
  { name: "Balai Lelang Indonesia (Balindo)", area: "Jakarta", deal: "Consignment auction", fee: "Negotiated", specialty: "Dedicated furniture category", contact: "balindo.com" },
  { name: "Legoas", area: "Jakarta (online auction)", deal: "Consignment auction", fee: "Negotiated", specialty: "Antiques & furniture lots", contact: "legoas.co.id · WA 0812-8322-8292" },
];

export type Channel = { rank: number; name: string; type: string; fee: string; bestFor: string };

export const ID_CHANNELS: Channel[] = [
  { rank: 1, name: "Instagram dealers + WhatsApp status (@klasikantik_galery 51K, @realantik_grandantik 39K, @warjoantik70)", type: "Online", fee: "0% (margin built into buyout)", bestFor: "Gilt cabinets, carved panels, display cabinets — dealers buy LOTS and arrange pickup" },
  { rank: 2, name: "Facebook Marketplace + 'barang lawas' groups", type: "Online", fee: "Free", bestFor: "Armchairs, marble tables, divider — Bandung buyers self-collect" },
  { rank: 3, name: "Sidharta Auctioneer (Jakarta)", type: "Offline", fee: "~10–25%", bestFor: "The 5–8 HERO pieces: regulator clock, gilt cabinets, fine lintels" },
  { rank: 4, name: "Tokopedia (+ TikTok Shop)", type: "Online", fee: "Up to 10%", bestFor: "Mirrors, small tables, chairs" },
  { rank: 5, name: "Dealer walk-ins (Bandung + Jalan Surabaya, Menteng)", type: "Offline", fee: "0 fee, instant cash — but ~40–60% of retail", bestFor: "Everything mid-range; Jalan Surabaya was 'quiet' (2025)" },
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
  { rank: 1, country: "USA", demand: "Large Dutch-Colonial market (1stDibs 337+, Chairish)", priceLevel: "HIGHEST — avg ~$3,868/piece; cabinets $1,800–4,500", friction: "0% base duty BUT ~19% US tariff on Indonesia (2026); 25% upholstered wood (paused)", shipping: "LCL $150–350/m³; all-in often 1.5–2×" },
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

/** What moves the price — the research's five levers, verbatim findings. */
export const PRICE_LEVERS: string[] = [
  "The story is worth 3–5× abroad — 'Dutch colonial estate provenance' unlocks dealer-ask prices; undocumented pieces compete with Jepara new-builds.",
  "Genuinely old translucent marble jumps Rp 4 jt → Rp 25 jt in Indonesia; marble adds 30–50% to abroad asks but 40–80 kg per m³ of freight.",
  "Intact gilding + original politur finish can double the price vs stripped/repainted pieces.",
  "Size and carving density scale steeply — crown-top Madura cabinets and gebyok panels price at multiples of plain pieces.",
  "Original parts & matched sets (Indische sets of 6 sell Rp 38–45 jt) beat restored singles.",
];
