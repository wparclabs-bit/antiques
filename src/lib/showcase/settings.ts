import { prisma } from "@/lib/db";
import { declareShowcaseCache } from "@/lib/revalidate";
import { imageUrl } from "@/lib/photos/cloudinary";
import type { Lang } from "./i18n";

// The Showcase's identity and contact details (ticket 02): one singleton
// row the family edits in Settings and the public pages read. This module
// is on the ADR-0004 public allow-list — it must never grow private fields.

export const DEFAULT_COLLECTION_NAME = "Our Indonesian Antiques";
// The tagline has NO default (Owner, 2026-11-05): an unset tagline shows
// nothing on the Showcase — the old fabricated "Pieces that tell a story."
// was a parked spec deviation (issue 02 says "no tagline" when unset).

export type ShowcaseSettingsView = {
  collectionName: string;
  tagline: string | null;
  collectionNameAlt: string | null;
  taglineAlt: string | null;
  whatsappNumber: string | null;
  heroUrl: string | null;
};

// Edge-cached like the item reads (busted by the Settings actions). A pure
// read — if the row does not exist yet, the collection-name default applies
// and no write happens inside the cached scope. The tagline stays null when
// unset: the Showcase renders nothing rather than a made-up line.
export async function getShowcaseSettings(): Promise<ShowcaseSettingsView> {
  "use cache";
  declareShowcaseCache();
  const row = await prisma.showcaseSetting.findUnique({ where: { id: "main" } });

  return {
    collectionName: row?.collectionName ?? DEFAULT_COLLECTION_NAME,
    tagline: row?.tagline ?? null,
    collectionNameAlt: row?.collectionNameAlt ?? null,
    taglineAlt: row?.taglineAlt ?? null,
    whatsappNumber: row?.whatsappNumber ?? null,
    heroUrl:
      row?.heroImagePublicId && row?.heroImageFormat
        ? imageUrl({ publicId: row.heroImagePublicId, format: row.heroImageFormat }, 1600)
        : null,
  };
}

// The brand line per visitor language (Owner's decision, 2026-11-01): the
// stored main fields are what ENGLISH visitors see — the family chose the
// English brand line first — and the optional Indonesian fields serve ID
// mode, falling back to the main ones. Mirrored from the items' rule.
export function collectionNameFor(
  lang: Lang,
  settings: ShowcaseSettingsView
): string {
  if (lang === "id") return settings.collectionNameAlt ?? settings.collectionName;
  return settings.collectionName;
}

export function taglineFor(
  lang: Lang,
  settings: ShowcaseSettingsView
): string | null {
  if (lang === "id") return settings.taglineAlt ?? settings.tagline;
  return settings.tagline;
}

// Strips a phone number to the digits wa.me wants (8–16 of them); null when
// the value cannot be a WhatsApp number. The single definition of "a valid
// number" — the Settings action and the deep-link builder share it.
export function whatsappDigits(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 16) return null;
  return digits;
}

// The buyer's one-tap reach-the-family link: a WhatsApp deep link with the
// message pre-filled. Null whenever no (valid) number is stored — callers
// render no button at all, never a dead link.
export function whatsappEnquireUrl(
  number: string | null,
  message: string
): string | null {
  if (!number) return null;
  const digits = whatsappDigits(number);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// The family's share-everywhere link (data-out ticket 02): text only and
// deliberately NO number — WhatsApp then shows its own chat picker, and the
// family chooses the recipient there. Unlike the enquire link it needs no
// stored number, so it always exists.
export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
