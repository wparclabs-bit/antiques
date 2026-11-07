import JSZip from "jszip";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { fetchPhotoBytes, originalUrl } from "@/lib/photos/cloudinary";
import { pieceBase, slugItem } from "@/lib/export/slug";
import { getListings, type ListingView } from "@/lib/listings/actions";

// Batch E: a category kit is built item-by-item; past this size the sync zip
// fights the serverless clock — split the export instead.
export const EXPORT_MAX_ITEMS = 100;

export class KitTooLargeError extends Error {
  constructor() {
    super("This category has too many items to export in one file (max 100).");
    this.name = "KitTooLargeError";
  }
}
import type { ItemCategory } from "@/generated/prisma/enums";

// Listing kits (ticket 06's noted v1 limitation, now built at the Owner's
// request 2026-10-25): everything a marketplace posting session needs, as
// one ZIP per listing — listing.txt (the copy-ready package: title,
// description, price, photo list) plus the photos as files, sized for that
// marketplace. Batches bundle one folder per item for a category ×
// marketplace, with a manifest saying what was included and what was
// skipped (and why). Marketplace posting happens on a PC; the phone keeps
// using copy + per-photo downloads.

export type ZipDownload = { filename: string; bytes: Buffer };

// Bundle folders carry the listing's short id so two pieces with the same
// name never collide inside one zip.
function slug(name: string, uniqueHint: string): string {
  return `${slugItem(name)}-${uniqueHint.slice(0, 4)}`;
}

// One listing's materials as folder contents: the package text plus every
// photo file. The folder is named for the ITEM — in a bundle the
// marketplace is constant, so the family navigates by piece. Missing
// photos (storage unconfigured, or a fetch failed) become manifest
// notes, not broken entries.
async function addKitFolder(
  zip: JSZip,
  listing: ListingView,
  itemName: string
): Promise<string[]> {
  const problems: string[] = [];
  const folder = zip.folder(slug(itemName, listing.id))!;
  folder.file("listing.txt", listing.draft!.packageText);

  if (listing.draft!.photoUrls.length === 0) {
    problems.push(`${listing.marketplace.name} listing has no photos`);
  }
  for (const [index, url] of listing.draft!.photoUrls.entries()) {
    const name = `photo-${index + 1}.jpg`;
    if (url === null) {
      problems.push(`${name}: photo URL unavailable — Cloudinary not configured`);
      continue;
    }
    const bytes = await fetchPhotoBytes(url);
    if (bytes === null) {
      problems.push(`${name}: could not be downloaded from photo storage`);
      continue;
    }
    folder.file(name, bytes);
  }
  return problems;
}

// The single-listing kit behind the item page's Download button. Null when
// the listing does not exist, is not on this item, or has ended — the
// route turns that into a 404.
export async function buildListingKit(
  itemId: string,
  listingId: string
): Promise<ZipDownload | null> {
  await requireUser();

  const view = await getListings(itemId);
  if (!view) return null;
  const listing = view.listings.find(
    (candidate) => candidate.id === listingId && candidate.status !== "ENDED"
  );
  if (!listing || listing.draft === null) return null;

  const zip = new JSZip();
  await addKitFolder(zip, listing, view.item.name);
  return {
    filename: `${slugItem(view.item.name)}-${listing.marketplace.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}.zip`,
    bytes: await zip.generateAsync({ type: "nodebuffer" }),
  };
}

// The category × marketplace bundle behind the Export page: one folder per
// item that has a non-ended listing on that marketplace, plus a manifest
// recording skipped items (cataloged pieces with no listing there yet) and
// any photo problems.
export async function buildCategoryKit(
  category: ItemCategory,
  marketplaceId: string
): Promise<ZipDownload | null> {
  await requireUser();

  const marketplace = await prisma.marketplace.findUnique({
    where: { id: marketplaceId },
  });
  if (!marketplace) return null;

  const items = await prisma.item.findMany({
    where: { category },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  // Batch E: the kit is built item-by-item; past this size the sync zip
  // fights the serverless clock — split the export instead.
  if (items.length > EXPORT_MAX_ITEMS) {
    throw new KitTooLargeError();
  }

  const zip = new JSZip();
  const included: string[] = [];
  const skipped: string[] = [];
  const problems: string[] = [];

  for (const item of items) {
    const view = await getListings(item.id);
    const listing = view?.listings.find(
      (candidate) =>
        candidate.marketplace.id === marketplaceId &&
        candidate.status !== "ENDED"
    );
    if (!view || !listing || listing.draft === null) {
      skipped.push(`${item.name} — no ${marketplace.name} listing yet`);
      continue;
    }
    included.push(item.name);
    problems.push(...(await addKitFolder(zip, listing, item.name)));
  }

  const manifest = [
    `INCLUDED (${included.length})`,
    ...included.map((name) => `  ${name}`),
    "",
    `SKIPPED (${skipped.length})`,
    ...skipped,
    "",
    `NOTES (${problems.length})`,
    ...problems,
    "",
    "Each folder holds listing.txt (title, description, price, photo list)",
    `with photos sized for ${marketplace.name}.`,
  ].join("\n");
  zip.file("manifest.txt", manifest);

  return {
    filename: `${category
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}-${marketplace.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}-kits.zip`,
    bytes: await zip.generateAsync({ type: "nodebuffer" }),
  };
}

// The per-item photos archive behind the item page's "Download photos (ZIP)"
// button (data-out ticket 01): every stored original in position order, in a
// zip named for the piece. Available from Cataloged onward — a Draft has
// nothing exportable yet, and the archive stays exportable after a sale.
// Honesty policy: a photo that cannot be resolved or downloaded is skipped
// — but if NOTHING made it in, there is no archive: null (→ 404) instead of
// an empty zip that would look like success (code-review fix, 2026-11-04).
// Naming matches the backup (Owner, 2026-11-04): the zip is `<piece>.zip`
// and every file inside carries the piece's name (`<piece>-1.jpg`, …).
export async function buildItemPhotosZip(itemId: string): Promise<ZipDownload | null> {
  await requireUser();

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: {
      name: true,
      slug: true,
      state: true,
      photos: { orderBy: { position: "asc" } },
    },
  });
  if (!item || item.state === "DRAFT" || item.photos.length === 0) return null;

  const base = pieceBase(item.slug, item.name);
  const zip = new JSZip();
  for (const [index, photo] of item.photos.entries()) {
    const url = originalUrl(photo);
    if (url === null) continue;
    const bytes = await fetchPhotoBytes(url);
    if (bytes === null) continue;
    zip.file(`${base}-${index + 1}.${photo.format}`, bytes);
  }
  if (Object.keys(zip.files).length === 0) return null;

  return {
    filename: `${base}.zip`,
    bytes: await zip.generateAsync({ type: "nodebuffer" }),
  };
}
