import { prisma } from "@/lib/db";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";
import { CATEGORY_TEMPLATES } from "@/lib/catalog/categories";
import { declareShowcaseCache } from "@/lib/revalidate";
import { watermarkedImageUrl } from "@/lib/photos/cloudinary";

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

/** The states a public page can legally receive — one name for the union
    that the wall's where-clause and every consumer type against. */
export type ShowcaseState = (typeof SHOWCASE_STATES)[number];

// `url` is the large view (piece page main photo, Open Graph); `small`
// serves the cards, the top strip, and thumbnails — a 600px variant that
// keeps the landing light on a phone.
export type ShowcasePhoto = {
  url: string;
  small: string;
  width: number;
  height: number;
};

export type ShowcaseItem = {
  id: string;
  slug: string | null;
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
  slug: true,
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

// Every Showcase read is edge-cached under the "showcase" tag and busted by
// the family's mutations (revalidateShowcase) — the window stays honest
// within seconds of an edit while visitors get cached responses. The
// cacheLife floor also covers changes made outside the app (direct DB work).
export async function listShowcaseItems(): Promise<ShowcaseItem[]> {
  "use cache";
  declareShowcaseCache();
  const rows = await prisma.item.findMany({
    where: { state: { in: [...SHOWCASE_STATES] } },
    orderBy: [{ category: "asc" }, { updatedAt: "desc" }],
    select: publicSelect,
  });
  return rows.map(toShowcaseItem);
}

// Accepts the item's slug OR its id (old shared links carry ids); the piece
// page redirects id hits to the canonical slug address. Null for unknown
// values AND for anything the Showcase never shows (Draft, Sold, Shipped).
export async function getShowcaseItem(
  slugOrId: string
): Promise<ShowcaseItem | null> {
  "use cache";
  declareShowcaseCache();
  const row = await prisma.item.findFirst({
    where: {
      state: { in: [...SHOWCASE_STATES] },
      OR: [{ slug: slugOrId }, { id: slugOrId }],
    },
    select: publicSelect,
  });
  return row ? toShowcaseItem(row) : null;
}

// The family's hand-picked "Top 5" (ticket 08), in rank order. Rank is set
// only by the cockpit's Settings form; anything hidden from the Showcase
// (sold, drafted) drops off the strip automatically.
export async function listTopShowcaseItems(): Promise<ShowcaseItem[]> {
  "use cache";
  declareShowcaseCache();
  const rows = await prisma.item.findMany({
    where: { state: { in: [...SHOWCASE_STATES] }, topRank: { not: null } },
    orderBy: { topRank: "asc" },
    select: publicSelect,
  });
  return rows.map(toShowcaseItem);
}

function toShowcaseItem(row: {
  id: string;
  slug: string | null;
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
    slug: row.slug,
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
        url: watermarkedImageUrl(photo, 1200) ?? "",
        small: watermarkedImageUrl(photo, 600) ?? "",
        width: photo.width,
        height: photo.height,
      }))
      .filter((photo) => photo.url !== ""),
  };
}

// The story in the visitor's language. Convention (Owner's decision,
// 2026-10-31): the main fields are what INDONESIAN readers see — that is
// what the family types first — and the optional second fields carry the
// ENGLISH version for foreign buyers. Single-language pieces show to
// everyone.
export function storyFor(
  lang: "en" | "id",
  item: { provenance: string | null; provenanceAlt: string | null }
): string | null {
  if (lang === "id") return item.provenance;
  return item.provenanceAlt ?? item.provenance;
}

// The name follows the same rule.
export function nameFor(
  lang: "en" | "id",
  item: { name: string; nameAlt: string | null }
): string {
  if (lang === "id") return item.name;
  return item.nameAlt ?? item.name;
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

// The landing and the sidebar walk the categories that have something to
// show (Owner's decision, 2026-11-01: empty categories hide themselves).
// Order stays template order; a category reappears the moment its first
// piece is Cataloged.
export function groupShowcaseByCategory(
  items: ShowcaseItem[]
): Array<{ category: ItemCategory; items: ShowcaseItem[] }> {
  const byCategory = new Map<ItemCategory, ShowcaseItem[]>();
  for (const item of items) {
    const group = byCategory.get(item.category) ?? [];
    group.push(item);
    byCategory.set(item.category, group);
  }
  return CATEGORY_TEMPLATES.flatMap((template) => {
    const group = byCategory.get(template.id);
    return group && group.length > 0
      ? [{ category: template.id, items: group }]
      : [];
  });
}
