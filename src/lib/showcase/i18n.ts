import type { ItemCategory } from "@/generated/prisma/enums";

// The Showcase's two languages (ticket 06). Pure module — no server imports —
// so both server pages and client toggles read it. UI strings translate;
// item names and stories follow the family's convention: the main fields
// are what Indonesian readers see, and the optional second fields carry the
// English version (see nameFor/storyFor in public-items.ts).

export type Lang = "en" | "id";

const EN_STRINGS = {
  viewPiece: "View piece",
  enquire: "Enquire about this piece",
  heroLine: "Colonial-era teak from our family home in Bandung — ask us about any piece.",
  whatsappCta: "WhatsApp us",
  contactLine: "You can contact us at",
  story: "The story",
  condition: "Condition",
  details: "Details",
  back: "Back to the collection",
  familyLogin: "Family login",
  curated: "Curated by our family",
  sidebarCta: "Message us on WhatsApp",
  sidebarCtaBody: "Hello, I'm interested in your antique collection.",
  photos: "Photos",
  topPicks: "Top picks",
  ledgerHeading: "Collection",
  forSaleBadge: "Pieces available for sale",
  forSaleNote: "Every piece is for sale — ask us about any of them.",
};

export const STRINGS: Record<Lang, Record<ShowcaseString, string>> = {
  en: EN_STRINGS,
  id: {
    viewPiece: "Lihat barang",
    enquire: "Tanya tentang barang ini",
    heroLine: "Perabot jati kolonial dari rumah keluarga kami di Bandung — tanyakan kepada kami.",
    whatsappCta: "Chat via WhatsApp",
    contactLine: "Anda dapat menghubungi kami di",
    story: "Ceritanya",
    condition: "Kondisi",
    details: "Rincian",
    back: "Kembali ke koleksi",
    familyLogin: "Login keluarga",
    curated: "Dikurasi oleh keluarga kami",
    sidebarCta: "Hubungi kami di WhatsApp",
    sidebarCtaBody: "Halo, saya tertarik dengan koleksi antik Anda.",
    photos: "Foto",
    topPicks: "Pilihan utama",
    ledgerHeading: "Koleksi",
    forSaleBadge: "Barang tersedia untuk dijual",
    forSaleNote: "Semua barang dijual — tanyakan kepada kami.",
  },
};

/** The honest availability label per showcase state, in the visitor's
    language — keyed off the wall's own states (public-items.ts). */
export const AVAILABILITY: Record<
  "CATALOGED" | "LISTED" | "RESERVED",
  Record<Lang, string>
> = {
  CATALOGED: { en: "Available", id: "Tersedia" },
  LISTED: { en: "Listed", id: "Dipajang" },
  RESERVED: { en: "Reserved", id: "Dipesan" },
};

/** "7 pieces" / "7 barang" — the ledger card and category page count line. */
export function piecesCount(lang: Lang, n: number): string {
  return lang === "id" ? `${n} barang` : `${n} ${n === 1 ? "piece" : "pieces"}`;
}

// Derived from the English dictionary, so a new string cannot be added to
// one language and forgotten in the other — the compiler refuses.
export type ShowcaseString = keyof typeof EN_STRINGS;

// The eight categories in the visitor's language (the cockpit's template
// labels stay English — this is the public translation of the same list).
export const CATEGORY_LABELS: Record<Lang, Record<ItemCategory, string>> = {
  en: {
    FURNITURE: "Furniture",
    SEATING: "Seating",
    TABLES: "Tables",
    CABINETS_STORAGE: "Cabinets & Storage",
    DECOR: "Decor",
    CERAMICS_PORCELAIN: "Ceramics & Porcelain",
    ART_PAINTINGS: "Art & Paintings",
    BOOKS: "Books",
    WATCH: "Watch",
    PEN: "Pen",
    FASHION: "Fashion",
    OTHER: "Other",
  },
  id: {
    FURNITURE: "Perabot",
    SEATING: "Kursi & Sofa",
    TABLES: "Meja",
    CABINETS_STORAGE: "Lemari & Peti",
    DECOR: "Dekorasi",
    CERAMICS_PORCELAIN: "Keramik & Porselen",
    ART_PAINTINGS: "Seni & Lukisan",
    BOOKS: "Buku",
    WATCH: "Jam",
    PEN: "Pena",
    FASHION: "Busana",
    OTHER: "Lainnya",
  },
};

// The buyer's one-tap message (data-out ticket 02): the visitor asks the
// family about THAT piece — name and page link pre-filled, so the chat
// shows the piece's photo preview card from the link's OG tags.
export function enquireMessage(lang: Lang, itemName: string, url: string): string {
  return lang === "id"
    ? `Halo! Saya ingin menanyakan barang ini: "${itemName}" ${url}`
    : `Hello! I would like to request this piece: "${itemName}" ${url}`;
}

// The family's share message (data-out ticket 02): what a chat receives
// when the cockpit Share button pushes a piece out. The English and
// Indonesian wordings are both kept here like every dictionary string; the
// cockpit sends the Indonesian one — the pieces' main fields are what
// Indonesian readers see, and family chats speak that language.
export function shareMessage(
  lang: Lang,
  itemName: string,
  storyLine: string | null,
  url: string
): string {
  const line = storyLine ? ` ${storyLine}` : "";
  return lang === "id"
    ? `Menurutmu bagaimana "${itemName}"?${line} ${url}`
    : `What do you think of "${itemName}"?${line} ${url}`;
}
