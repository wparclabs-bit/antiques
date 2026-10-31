import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/db";
import { imageUrl } from "@/lib/photos/cloudinary";

// The Showcase's identity and contact details (ticket 02): one singleton
// row the family edits in Settings and the public pages read. This module
// is on the ADR-0004 public allow-list — it must never grow private fields.

export const DEFAULT_COLLECTION_NAME = "Our Indonesian Antiques";
export const DEFAULT_TAGLINE = "Pieces that tell a story.";

export type ShowcaseSettingsView = {
  collectionName: string;
  tagline: string | null;
  whatsappNumber: string | null;
  heroUrl: string | null;
};

// Edge-cached like the item reads (busted by the Settings actions). A pure
// read — if the row does not exist yet, the defaults apply and no write
// happens inside the cached scope.
export async function getShowcaseSettings(): Promise<ShowcaseSettingsView> {
  "use cache";
  cacheTag("showcase");
  cacheLife("minutes");
  const row = await prisma.showcaseSetting.findUnique({ where: { id: "main" } });

  return {
    collectionName: row?.collectionName ?? DEFAULT_COLLECTION_NAME,
    tagline: row?.tagline ?? DEFAULT_TAGLINE,
    whatsappNumber: row?.whatsappNumber ?? null,
    heroUrl:
      row?.heroImagePublicId && row?.heroImageFormat
        ? imageUrl({ publicId: row.heroImagePublicId, format: row.heroImageFormat }, 1600)
        : null,
  };
}

// The buyer's one-tap reach-the-family link: a WhatsApp deep link with the
// message pre-filled. Null whenever no (valid) number is stored — callers
// render no button at all, never a dead link.
export function whatsappEnquireUrl(
  number: string | null,
  message: string
): string | null {
  if (!number) return null;
  const digits = number.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 16) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
