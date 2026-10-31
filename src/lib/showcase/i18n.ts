import type { ItemCategory } from "@/generated/prisma/enums";

// The Showcase's two languages (ticket 06). Pure module — no server imports —
// so both server pages and client toggles read it. UI strings translate;
// item stories show as the family typed them (main story for English, the
// optional second story for Indonesian, falling back to whichever exists).

export type Lang = "en" | "id";

export const STRINGS: Record<Lang, Record<ShowcaseString, string>> = {
  en: {
    viewPiece: "View piece",
    enquire: "Enquire about this piece",
    comingSoon: "Pieces coming soon",
    story: "The story",
    condition: "Condition",
    details: "Details",
    back: "Back to the collection",
    familyLogin: "Family login",
    curated: "Curated by our family",
    sidebarCta: "Message us on WhatsApp",
    sidebarCtaBody: "Hello, I'm interested in your antique collection.",
    gallery: "Photos",
    topPicks: "Top picks",
  },
  id: {
    viewPiece: "Lihat barang",
    enquire: "Tanya tentang barang ini",
    comingSoon: "Koleksi segera hadir",
    story: "Ceritanya",
    condition: "Kondisi",
    details: "Detail",
    back: "Kembali ke koleksi",
    familyLogin: "Login keluarga",
    curated: "Dikurasi oleh keluarga kami",
    sidebarCta: "Hubungi kami di WhatsApp",
    sidebarCtaBody: "Halo, saya tertarik dengan koleksi antik Anda.",
    gallery: "Foto",
    topPicks: "Pilihan utama",
  },
};

export type ShowcaseString =
  | "viewPiece"
  | "enquire"
  | "comingSoon"
  | "story"
  | "condition"
  | "details"
  | "back"
  | "familyLogin"
  | "curated"
  | "sidebarCta"
  | "sidebarCtaBody"
  | "gallery"
  | "topPicks";

// The eight categories in the visitor's language (the cockpit's template
// labels stay English — this is the public translation of the same list).
export const CATEGORY_LABELS: Record<Lang, Record<ItemCategory, string>> = {
  en: {
    FURNITURE: "Furniture",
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
    CERAMICS_PORCELAIN: "Keramik & Porselen",
    ART_PAINTINGS: "Seni & Lukisan",
    BOOKS: "Buku",
    WATCH: "Jam",
    PEN: "Pena",
    FASHION: "Busana",
    OTHER: "Lainnya",
  },
};

export function enquireMessage(lang: Lang, itemName: string): string {
  return lang === "id"
    ? `Halo, saya tertarik dengan "${itemName}" dari Showcase Anda.`
    : `Hello, I'm interested in "${itemName}" from your Showcase.`;
}
