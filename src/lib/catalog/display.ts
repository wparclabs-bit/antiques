import type { ItemCategory, ItemState } from "@/generated/prisma/enums";
import { CATEGORY_TEMPLATES, templateFor } from "./categories";

// Small pure helpers for rendering catalog data in pages.

export const STATE_LABELS: Record<ItemState, string> = {
  DRAFT: "Draft",
  CATALOGED: "Cataloged",
  LISTED: "Listed",
  RESERVED: "Reserved",
  SOLD: "Sold",
  SHIPPED: "Shipped",
};

export function categoryLabel(category: ItemCategory): string {
  return templateFor(category).label;
}

export function isKnownCategory(value: string): value is ItemCategory {
  return CATEGORY_TEMPLATES.some((t) => t.id === value);
}

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// Currencies the family prices in (the server accepts any 3-letter code;
// this list is what the forms offer).
export const CURRENCIES = ["USD", "EUR", "GBP", "IDR", "SGD", "JPY"] as const;

// What "any 3-letter code" means, spelled once — every form action that
// reads a currency validates against this.
export const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

// The one currency rule every money-reading action shares: exactly three
// ASCII letters, folded to uppercase by hand. Callers trim; this owns the
// rest. The raw-value check comes FIRST because a locale-aware
// toUpperCase() folds "ı" (U+0131) into ASCII "I" — "ısd" became "USD" —
// and a Kelvin sign survives uppercasing intact.
export function parseCurrencyCode(raw: string): string | null {
  if (!/^[A-Za-z]{3}$/.test(raw)) return null;
  return raw.replace(/[a-z]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 32)
  );
}

// What "a price" means, spelled once — every form action that reads one
// validates against this: digits with up to two decimals, as marketplaces
// pay. (Actions reject 0 where a price must be positive; this fixes the
// shape only.)
export const MONEY_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;

// Phase 5.5 (Owner, 2026-11-28): the public dimension chip with labels.
// Unlabeled "75 × 70 × 70 cm" made every reader guess which number was
// which — the Owner circled it on the live category page. The warehouse
// map: depthCm = panjang (length), widthCm = lebar (width), heightCm =
// tinggi (height); the ID order follows the Indonesian listing convention
// P × L × T, the EN order L × W × H. Parts render only for measurements
// that exist; no measurements → null (no chip at all).
export function dimensionChip(
  attributes: Record<string, unknown>,
  lang: "en" | "id"
): string | null {
  const num = (key: string): number | null => {
    const value = attributes[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const depth = num("depthCm");
  const width = num("widthCm");
  const height = num("heightCm");
  if (depth === null && width === null && height === null) return null;
  const labels = {
    id: { first: "P", second: "L", third: "T" },
    en: { first: "L", second: "W", third: "H" },
  }[lang];
  const parts: string[] = [];
  if (depth !== null) parts.push(`${labels.first} ${depth}`);
  if (width !== null) parts.push(`${labels.second} ${width}`);
  if (height !== null) parts.push(`${labels.third} ${height}`);
  return `${parts.join(" × ")} cm`;
}
