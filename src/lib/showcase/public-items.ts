import { prisma } from "@/lib/db";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";
import { CATEGORY_TEMPLATES } from "@/lib/catalog/categories";
import { imageUrl } from "@/lib/photos/cloudinary";

// ─── The wall (ADR-0004) ────────────────────────────────────────────────────
//
// Everything outside /family is public the moment it ships, so the Showcase
// pages read Items ONLY through this module — never Prisma directly. The
// `select` below IS the privacy guarantee: cost basis, SKBCB certificate
// data, valuations, comparables, listings, sales, and lifecycle history are
// not just filtered out of the payloads, they are never fetched. The tests
// in public-items.test.ts prove both halves.
//
// Allowed here: name, category, state, provenance (the story), condition
// notes, the category-template attributes, and photo display URLs.

export const SHOWCASE_STATES = [
  "CATALOGED",
  "LISTED",
  "RESERVED",
] as const satisfies readonly ItemState[];

export type ShowcasePhoto = { url: string; width: number; height: number };

export type ShowcaseItem = {
  id: string;
  name: string;
  nameAlt: string | null;
  category: ItemCategory;
  state: ItemState;
  provenance: string | null;
  provenanceAlt: string | null;
  conditionNotes: string | null;
  attributes: Record<string, string | number>;
  photos: ShowcasePhoto[];
  topRank: number | null;
};

const publicSelect = {
  id: true,
  name: true,
  nameAlt: true,
  category: true,
  state: true,
  provenance: true,
  provenanceAlt: true,
  conditionNotes: true,
  attributes: true,
  topRank: true,
  photos: {
    orderBy: { position: "asc" as const },
    select: { publicId: true, format: true, width: true, height: true },
  },
};

// Every Showcase page renders per request (same policy as the cockpit: the
// family edits records and the window must show them immediately).
export async function listShowcaseItems(): Promise<ShowcaseItem[]> {
  const rows = await prisma.item.findMany({
    where: { state: { in: [...SHOWCASE_STATES] } },
    orderBy: [{ category: "asc" }, { updatedAt: "desc" }],
    select: publicSelect,
  });
  return rows.map(toShowcaseItem);
}

// Null for unknown ids AND for anything the Showcase never shows (Draft,
// Sold, Shipped) — the public page simply doesn't exist for those.
export async function getShowcaseItem(id: string): Promise<ShowcaseItem | null> {
  const row = await prisma.item.findFirst({
    where: { id, state: { in: [...SHOWCASE_STATES] } },
    select: publicSelect,
  });
  return row ? toShowcaseItem(row) : null;
}

// The family's hand-picked "Top 5" (ticket 08), in rank order. Rank is set
// only by the cockpit's Settings form; anything hidden from the Showcase
// (sold, drafted) drops off the strip automatically.
export async function listTopShowcaseItems(): Promise<ShowcaseItem[]> {
  const rows = await prisma.item.findMany({
    where: { state: { in: [...SHOWCASE_STATES] }, topRank: { not: null } },
    orderBy: { topRank: "asc" },
    select: publicSelect,
  });
  return rows.map(toShowcaseItem);
}

function toShowcaseItem(row: {
  id: string;
  name: string;
  nameAlt: string | null;
  category: ItemCategory;
  state: ItemState;
  provenance: string | null;
  provenanceAlt: string | null;
  conditionNotes: string | null;
  attributes: unknown;
  topRank: number | null;
  photos: { publicId: string; format: string; width: number; height: number }[];
}): ShowcaseItem {
  return {
    id: row.id,
    name: row.name,
    nameAlt: row.nameAlt,
    category: row.category,
    state: row.state,
    provenance: row.provenance,
    provenanceAlt: row.provenanceAlt,
    conditionNotes: row.conditionNotes,
    attributes: (row.attributes ?? {}) as Record<string, string | number>,
    topRank: row.topRank,
    photos: row.photos
      .map((photo) => ({
        url: imageUrl(photo, 1200) ?? "",
        width: photo.width,
        height: photo.height,
      }))
      .filter((photo) => photo.url !== ""),
  };
}

// The story in the visitor's language (ticket 06): Indonesian readers get
// the second story when the family wrote one, everyone else (and everyone,
// when only one story exists) reads the main one.
export function storyFor(
  lang: "en" | "id",
  item: { provenance: string | null; provenanceAlt: string | null }
): string | null {
  if (lang === "id") return item.provenanceAlt ?? item.provenance;
  return item.provenance ?? item.provenanceAlt;
}

// The name follows the same rule (ticket 08 follow-up): Indonesian readers
// get the second name when it exists, everyone else the main name.
export function nameFor(
  lang: "en" | "id",
  item: { name: string; nameAlt: string | null }
): string {
  if (lang === "id") return item.nameAlt ?? item.name;
  return item.name;
}

// The card's one-line teaser: the story's first non-empty line, trimmed to
// roughly one line's worth of text.
export function storyTeaser(story: string | null): string | null {
  if (!story) return null;
  const firstLine =
    story
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "";
  if (firstLine.length === 0) return null;
  if (firstLine.length <= 90) return firstLine;
  return `${firstLine.slice(0, 87).trimEnd()}…`;
}

// The landing walks every category in template order — all eight are always
// visible (the family fills any empty ones); this hands each section its
// items, empty list included.
export function groupShowcaseByCategory(
  items: ShowcaseItem[]
): Array<{ category: ItemCategory; items: ShowcaseItem[] }> {
  const byCategory = new Map<ItemCategory, ShowcaseItem[]>();
  for (const item of items) {
    const group = byCategory.get(item.category) ?? [];
    group.push(item);
    byCategory.set(item.category, group);
  }
  return CATEGORY_TEMPLATES.map((template) => ({
    category: template.id,
    items: byCategory.get(template.id) ?? [],
  }));
}
