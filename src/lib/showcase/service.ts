import { getShowcaseSettings } from "./settings";
import {
  groupShowcaseByCategory,
  listShowcaseItems,
  listTopShowcaseItems,
  type ShowcaseItem,
} from "./public-items";
import { CATEGORY_LABELS } from "./i18n";
// A pure leaf mapping (category → slug) that happens to live beside the
// showcase route group; importing it keeps ONE slug definition instead of
// forking the list into the service layer.
import { sectionMeta } from "@/app/(showcase)/category-meta";

// The landing payload (Phase 3, PR 3.2 — file 15 §3): a composition of the
// EXISTING pure reads. The privacy wall is public-items.ts itself — a
// finance field cannot appear here by construction.
export type ShowcasePiece = {
  name: string;
  nameAlt: string | null;
  slug: string;
  category: string;
  story: string;
  storyAlt: string | null;
  attributes: Record<string, string | number>;
  photos: { deliveryUrl: string; position: number }[];
};

export type ShowcaseLanding = {
  collectionName: string;
  tagline: string | null;
  heroImageUrl: string | null;
  topPicks: ShowcasePiece[];
  categories: { slug: string; name: string; piecesCount: number }[];
};

function toPiece(item: ShowcaseItem): ShowcasePiece {
  return {
    name: item.name,
    nameAlt: item.nameAlt,
    slug: item.slug!,
    category: item.category,
    story: item.provenance ?? "",
    storyAlt: item.provenanceAlt,
    attributes: item.attributes,
    photos: item.photos.map((photo, index) => ({
      deliveryUrl: photo.url,
      position: index + 1,
    })),
  };
}

export async function getShowcaseLanding(): Promise<ShowcaseLanding> {
  const [settings, items, topItems] = await Promise.all([
    getShowcaseSettings(),
    listShowcaseItems(),
    listTopShowcaseItems(),
  ]);

  const sections = groupShowcaseByCategory(items);
  const categories = sections.map(({ category, items: categoryItems }) => ({
    slug: sectionMeta(category).slug,
    name: CATEGORY_LABELS.en[category],
    piecesCount: categoryItems.length,
  }));

  return {
    collectionName: settings.collectionName,
    tagline: settings.tagline,
    heroImageUrl: settings.heroUrl,
    topPicks: topItems.map(toPiece),
    categories,
  };
}
