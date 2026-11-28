import type { ItemCategory } from "@/generated/prisma/enums";

// The attribute schema each category's Items carry (spec: "category
// templates"). The same definitions drive the entry form, the server-side
// validation, and the item detail page, so the three can never drift apart.
//
// Field types:
//   text   — free text, trimmed before storing
//   number — positive number (measurements and counts)
//   select — one of a fixed set of options
//
// Fields flagged `measurement` are the manual measurements per category
// template; the shipping ticket will read them for its estimates.
//
// Every field carries BOTH labels (Phase 5.5, Owner 2026-11-28): `label`
// is what the English cockpit form shows, `labelId` is what the Indonesian
// public piece page shows — the categories test refuses a field missing
// either. Values themselves stay as the family typed them.

export type CategoryField = {
  key: string;
  label: string;
  labelId: string;
  type: "text" | "number" | "select";
  required?: boolean;
  unit?: string;
  options?: string[];
  placeholder?: string;
  measurement?: boolean;
  // Fields that help a marketplace search find similar sold items — the
  // sold-search links (src/lib/valuation/search-links.ts) fold them into
  // the query after the item's name.
  identifying?: boolean;
};

export type CategoryTemplate = {
  id: ItemCategory;
  label: string;
  fields: CategoryField[];
};

// The furniture-family attribute schema, shared by Furniture and the four
// categories it split into (Owner's 2026-11-01 decision): every piece keeps
// wood/material, style, period, and measurements, so shipping, drafts, and
// hashtags read them identically wherever a piece is filed.
const FURNITURE_FIELDS: CategoryField[] = [
  { key: "material", label: "Wood / material", labelId: "Kayu / bahan", type: "text", required: true, identifying: true, placeholder: "e.g. Teak, Mahogany" },
  { key: "style", label: "Style", labelId: "Gaya", type: "text", identifying: true, placeholder: "e.g. Colonial, Art Deco" },
  { key: "period", label: "Period", labelId: "Periode", type: "text", identifying: true, placeholder: "e.g. Early 20th century" },
  { key: "heightCm", label: "Height", labelId: "Tinggi", type: "number", required: true, unit: "cm", measurement: true },
  { key: "widthCm", label: "Width", labelId: "Lebar", type: "number", required: true, unit: "cm", measurement: true },
  { key: "depthCm", label: "Depth", labelId: "Panjang", type: "number", required: true, unit: "cm", measurement: true },
  { key: "weightKg", label: "Weight", labelId: "Berat", type: "number", unit: "kg", measurement: true },
];

export const CATEGORY_TEMPLATES: CategoryTemplate[] = [
  {
    id: "FURNITURE",
    label: "Furniture",
    fields: FURNITURE_FIELDS,
  },
  {
    id: "SEATING",
    label: "Seating",
    fields: FURNITURE_FIELDS,
  },
  {
    id: "TABLES",
    label: "Tables",
    fields: FURNITURE_FIELDS,
  },
  {
    id: "CABINETS_STORAGE",
    label: "Cabinets & Storage",
    fields: FURNITURE_FIELDS,
  },
  {
    id: "DECOR",
    label: "Decor",
    fields: FURNITURE_FIELDS,
  },
  {
    id: "CERAMICS_PORCELAIN",
    label: "Ceramics & Porcelain",
    fields: [
      { key: "makersMark", label: "Maker's mark", labelId: "Cap pembuat", type: "text", identifying: true, placeholder: "Mark on the base, if any" },
      { key: "technique", label: "Technique", labelId: "Teknik", type: "text", identifying: true, placeholder: "e.g. Blue & white, Famille Rose" },
      { key: "period", label: "Period", labelId: "Periode", type: "text", placeholder: "e.g. Qing dynasty, 19th century" },
      { key: "origin", label: "Origin", labelId: "Asal", type: "text", identifying: true, placeholder: "e.g. Jingdezhen, Delft" },
      { key: "heightCm", label: "Height", labelId: "Tinggi", type: "number", required: true, unit: "cm", measurement: true },
      { key: "diameterCm", label: "Diameter", labelId: "Diameter", type: "number", required: true, unit: "cm", measurement: true },
      { key: "weightKg", label: "Weight", labelId: "Berat", type: "number", unit: "kg", measurement: true },
    ],
  },
  {
    id: "ART_PAINTINGS",
    label: "Art & Paintings",
    fields: [
      { key: "artist", label: "Artist", labelId: "Pelukis", type: "text", required: true, identifying: true, placeholder: "e.g. Raden Saleh, Unknown" },
      { key: "medium", label: "Medium", labelId: "Medium", type: "text", required: true, placeholder: "e.g. Oil on canvas" },
      { key: "subject", label: "Subject", labelId: "Objek", type: "text", identifying: true },
      { key: "signature", label: "Signature", labelId: "Tanda tangan", type: "text", placeholder: "e.g. Signed lower right" },
      {
        key: "framed",
        label: "Framing",
        labelId: "Bingkai",
        type: "select",
        options: ["Framed", "Unframed"],
      },
      { key: "imageHeightCm", label: "Image height", labelId: "Tinggi gambar", type: "number", required: true, unit: "cm", measurement: true },
      { key: "imageWidthCm", label: "Image width", labelId: "Lebar gambar", type: "number", required: true, unit: "cm", measurement: true },
      { key: "frameHeightCm", label: "Frame height", labelId: "Tinggi bingkai", type: "number", unit: "cm", measurement: true },
      { key: "frameWidthCm", label: "Frame width", labelId: "Lebar bingkai", type: "number", unit: "cm", measurement: true },
    ],
  },
  {
    id: "BOOKS",
    label: "Books",
    fields: [
      { key: "author", label: "Author", labelId: "Penulis", type: "text", required: true, identifying: true },
      { key: "publisher", label: "Publisher", labelId: "Penerbit", type: "text", identifying: true },
      { key: "yearPublished", label: "Year published", labelId: "Tahun terbit", type: "text", placeholder: "e.g. 1923" },
      { key: "edition", label: "Edition", labelId: "Edisi", type: "text", identifying: true, placeholder: "e.g. First edition" },
      { key: "language", label: "Language", labelId: "Bahasa", type: "text" },
      { key: "pageCount", label: "Pages", labelId: "Jumlah halaman", type: "number" },
      { key: "heightCm", label: "Height", labelId: "Tinggi", type: "number", required: true, unit: "cm", measurement: true },
      { key: "widthCm", label: "Width", labelId: "Lebar", type: "number", required: true, unit: "cm", measurement: true },
      { key: "thicknessCm", label: "Thickness", labelId: "Ketebalan", type: "number", unit: "cm", measurement: true },
      { key: "weightKg", label: "Weight", labelId: "Berat", type: "number", unit: "kg", measurement: true },
    ],
  },
  {
    id: "WATCH",
    label: "Watch",
    fields: [
      { key: "brand", label: "Brand", labelId: "Merek", type: "text", required: true, identifying: true, placeholder: "e.g. Omega, Seiko" },
      { key: "model", label: "Model", labelId: "Model", type: "text", identifying: true },
      {
        key: "movement",
        label: "Movement",
        labelId: "Mesin",
        type: "select",
        required: true,
        options: ["Manual winding", "Automatic", "Quartz"],
      },
      { key: "caseMaterial", label: "Case material", labelId: "Bahan casing", type: "text", required: true, placeholder: "e.g. Stainless steel, 18k gold" },
      { key: "caseDiameterMm", label: "Case diameter", labelId: "Diameter casing", type: "number", unit: "mm", measurement: true },
      { key: "period", label: "Year / period", labelId: "Tahun / periode", type: "text", identifying: true, placeholder: "e.g. 1960s" },
      { key: "serialNumber", label: "Serial number", labelId: "Nomor seri", type: "text" },
    ],
  },
  {
    id: "PEN",
    label: "Pen",
    fields: [
      { key: "brand", label: "Brand", labelId: "Merek", type: "text", required: true, placeholder: "e.g. Montblanc, Parker" },
      { key: "model", label: "Model", labelId: "Model", type: "text", identifying: true },
      { key: "material", label: "Material", labelId: "Bahan", type: "text", placeholder: "e.g. Black lacquer, celluloid" },
      { key: "nib", label: "Nib", labelId: "Nib / ujung pena", type: "text", placeholder: "e.g. 14k gold, fine" },
      {
        key: "fillingMechanism",
        label: "Filling mechanism",
        labelId: "Sistem pengisian",
        type: "select",
        options: ["Piston", "Cartridge / converter", "Eyedropper", "Lever filler", "Other"],
      },
      { key: "lengthCm", label: "Length (capped)", labelId: "Panjang (tertutup)", type: "number", unit: "cm", measurement: true },
      { key: "weightG", label: "Weight", labelId: "Berat", type: "number", unit: "g", measurement: true },
    ],
  },
  {
    // Clothing, bags, and textiles among the heirlooms — added at the
    // Owner's request (2026-10-25) with the same single-source pattern.
    id: "FASHION",
    label: "Fashion",
    fields: [
      { key: "garment", label: "Type of piece", labelId: "Jenis barang", type: "text", required: true, identifying: true, placeholder: "e.g. Kebaya, Evening dress, Handbag, Batik cloth" },
      { key: "material", label: "Material", labelId: "Bahan", type: "text", identifying: true, placeholder: "e.g. Silk, Ikat cotton, Leather" },
      { key: "designer", label: "Designer / brand", labelId: "Desainer / merek", type: "text", identifying: true, placeholder: "e.g. Iwan Tirta, Hermès, None (hand-sewn)" },
      { key: "size", label: "Size", labelId: "Ukuran", type: "text", placeholder: "e.g. M, 38, fits 90 cm bust" },
      { key: "period", label: "Period / era", labelId: "Periode / era", type: "text", identifying: true, placeholder: "e.g. 1960s" },
      { key: "lengthCm", label: "Length", labelId: "Panjang", type: "number", required: true, unit: "cm", measurement: true },
      { key: "widthCm", label: "Width", labelId: "Lebar", type: "number", required: true, unit: "cm", measurement: true },
      { key: "depthCm", label: "Depth (folded / bags)", labelId: "Kedalaman (terlipat / tas)", type: "number", unit: "cm", measurement: true },
      { key: "weightKg", label: "Weight", labelId: "Berat", type: "number", unit: "kg", measurement: true },
    ],
  },
  {
    // Anything outside the main categories: a free-form record of what
    // the piece is, plus the general attributes every antique shares.
    id: "OTHER",
    label: "Other",
    fields: [
      { key: "object", label: "What is it?", labelId: "Apa ini?", type: "text", required: true, identifying: true, placeholder: "e.g. Wayang kulit puppet, brass scale" },
      { key: "material", label: "Material", labelId: "Bahan", type: "text", placeholder: "e.g. Brass, wood, textile" },
      { key: "period", label: "Period", labelId: "Periode", type: "text", placeholder: "e.g. 19th century" },
      { key: "origin", label: "Place of origin", labelId: "Tempat asal", type: "text", placeholder: "e.g. Yogyakarta, China" },
      { key: "heightCm", label: "Height", labelId: "Tinggi", type: "number", unit: "cm", measurement: true },
      { key: "widthCm", label: "Width", labelId: "Lebar", type: "number", unit: "cm", measurement: true },
      { key: "depthCm", label: "Depth", labelId: "Panjang", type: "number", unit: "cm", measurement: true },
      { key: "weightKg", label: "Weight", labelId: "Berat", type: "number", unit: "kg", measurement: true },
    ],
  },
];

export function templateFor(category: ItemCategory): CategoryTemplate {
  const template = CATEGORY_TEMPLATES.find((t) => t.id === category);
  if (!template) {
    throw new Error(`No template for category ${category}`);
  }
  return template;
}
