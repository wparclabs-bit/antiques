import {
  Amphora,
  Armchair,
  BookOpen,
  Palette,
  PenTool,
  Shapes,
  Shirt,
  Watch,
  type LucideIcon,
} from "lucide-react";
import type { ItemCategory } from "@/generated/prisma/enums";

// The eight showcase sections, in display order: the anchor slug each one
// is bookmarked by and the icon it wears in the sidebar and section headers.
export const CATEGORY_SECTIONS: Array<{
  category: ItemCategory;
  slug: string;
  Icon: LucideIcon;
}> = [
  { category: "FURNITURE", slug: "furniture", Icon: Armchair },
  { category: "CERAMICS_PORCELAIN", slug: "ceramics", Icon: Amphora },
  { category: "ART_PAINTINGS", slug: "art", Icon: Palette },
  { category: "BOOKS", slug: "books", Icon: BookOpen },
  { category: "WATCH", slug: "watch", Icon: Watch },
  { category: "PEN", slug: "pen", Icon: PenTool },
  { category: "FASHION", slug: "fashion", Icon: Shirt },
  { category: "OTHER", slug: "other", Icon: Shapes },
];
