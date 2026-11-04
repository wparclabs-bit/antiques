import {
  Amphora,
  Archive,
  Armchair,
  BookOpen,
  Frame,
  Palette,
  PenTool,
  Shapes,
  Shirt,
  Sofa,
  Table,
  Watch,
  type LucideIcon,
} from "lucide-react";
import type { ItemCategory } from "@/generated/prisma/enums";
import { CATEGORY_TEMPLATES } from "@/lib/catalog/categories";

// The showcase sections, in display order — the order itself comes
// from CATEGORY_TEMPLATES (single source), so a new category cannot be
// added to the catalog and forgotten here: the Record below refuses to
// compile until the new category has a slug and an icon.
const SLUGS_AND_ICONS: Record<
  ItemCategory,
  { slug: string; Icon: LucideIcon }
> = {
  FURNITURE: { slug: "furniture", Icon: Armchair },
  SEATING: { slug: "seating", Icon: Sofa },
  TABLES: { slug: "tables", Icon: Table },
  CABINETS_STORAGE: { slug: "cabinets", Icon: Archive },
  DECOR: { slug: "decor", Icon: Frame },
  CERAMICS_PORCELAIN: { slug: "ceramics", Icon: Amphora },
  ART_PAINTINGS: { slug: "art", Icon: Palette },
  BOOKS: { slug: "books", Icon: BookOpen },
  WATCH: { slug: "watch", Icon: Watch },
  PEN: { slug: "pen", Icon: PenTool },
  FASHION: { slug: "fashion", Icon: Shirt },
  OTHER: { slug: "other", Icon: Shapes },
};

export const CATEGORY_SECTIONS: Array<{
  category: ItemCategory;
  slug: string;
  Icon: LucideIcon;
}> = CATEGORY_TEMPLATES.map((template) => ({
  category: template.id,
  ...SLUGS_AND_ICONS[template.id],
}));

// The anchor slug and icon for one category (the landing's section headers).
export function sectionMeta(category: ItemCategory): {
  slug: string;
  Icon: LucideIcon;
} {
  return SLUGS_AND_ICONS[category];
}

/** The category behind a /category/<slug> URL — null for unknown slugs. */
export function categoryBySlug(slug: string): ItemCategory | null {
  const entry = Object.entries(SLUGS_AND_ICONS).find(
    ([, value]) => value.slug === slug,
  );
  return entry ? (entry[0] as ItemCategory) : null;
}
