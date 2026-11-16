import JSZip from "jszip";
import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/catalog/errors";
import { fetchPhotoBytes, originalUrl } from "@/lib/photos/cloudinary";
import { pieceBase, slugItem } from "@/lib/export/slug";
import {
  buildListingDraft,
  buildPackageText,
  formatForMarketplace,
  type DraftItemInput,
} from "@/lib/listings/drafts";
import type { Principal } from "@/lib/catalog/service";

// The export route's use-case (Phase 4, PR 4.4 — file 03 §7). One ZIP per
// call: photos-zip bundles one folder per piece in the BACKUP naming
// (<slug>/<slug>-N.<ext>); listing-kit adds each piece's most recent live
// listing package (listing.txt + the marketplace-sized photos) — the
// package text comes from the same pure builders the cockpit drafts use,
// so a scripted kit is byte-for-byte a cockpit kit. The honesty policy is
// the cockpit's: unexportable pieces land in the manifest, and a
// selection where NOTHING made it in is null (→ 404), never an empty zip
// that would look like success. Scope export:run. The 50-second soft
// deadline between items turns a runaway bundle into a 504 asking for
// fewer items (the route's maxDuration ceiling is 60 s).

export type AuditContext = { requestId?: string | null; ip?: string | null };

export const EXPORT_MAX_ITEMS = 25;
const DEADLINE_MS = 50_000;

export class ExportDeadlineError extends Error {
  constructor() {
    super("The export ran out of time — request fewer items.");
    this.name = "ExportDeadlineError";
  }
}

function assertExportRun(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("export:run")) {
    throw new ForbiddenError("This token lacks the export:run scope.");
  }
}

export type ExportBundle = { filename: string; bytes: Buffer };

function validateSelection(input: { kind?: unknown; itemIds?: unknown }): {
  kind: "photos-zip" | "listing-kit";
  itemIds: string[];
} {
  const kind = input.kind;
  if (kind !== "photos-zip" && kind !== "listing-kit") {
    throw new ValidationError("Unknown export kind — photos-zip or listing-kit.");
  }
  const itemIds = input.itemIds;
  if (
    !Array.isArray(itemIds) ||
    itemIds.length < 1 ||
    itemIds.length > EXPORT_MAX_ITEMS ||
    itemIds.some((id) => typeof id !== "string")
  ) {
    throw new ValidationError(`Bring 1–${EXPORT_MAX_ITEMS} item ids per export.`);
  }
  return { kind, itemIds: itemIds as string[] };
}

export async function buildItemsExport(
  principal: Principal,
  input: { kind?: unknown; itemIds?: unknown },
  ctx?: AuditContext
): Promise<ExportBundle | null> {
  assertExportRun(principal);
  void ctx;
  const { kind, itemIds } = validateSelection(input);

  const startedAt = Date.now();
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds } },
    include: { photos: { orderBy: { position: "asc" } } },
  });
  const byId = new Map(items.map((item) => [item.id, item]));

  // Manifest order follows the REQUEST, not the database — a script that
  // lists its pieces gets its pieces back in its own order.
  const zip = new JSZip();
  const included: string[] = [];
  const skipped: string[] = [];

  let singleFilename: string | null = null;

  for (const id of itemIds) {
    const item = byId.get(id);
    const label = item?.name ?? `unknown piece (${id})`;

    if (Date.now() - startedAt > DEADLINE_MS) {
      throw new ExportDeadlineError();
    }

    if (kind === "photos-zip") {
      if (!item || item.state === "DRAFT" || item.photos.length === 0) {
        skipped.push(`${label} — a draft or photo-less piece has nothing to export`);
        continue;
      }
      const base = pieceBase(item.slug, item.name);
      const folder = zip.folder(base)!;
      let packed = 0;
      for (const [index, photo] of item.photos.entries()) {
        const url = originalUrl(photo);
        if (url === null) continue;
        const bytes = await fetchPhotoBytes(url);
        if (bytes === null) continue;
        folder.file(`${base}-${index + 1}.${photo.format}`, bytes);
        packed += 1;
      }
      if (packed === 0) {
        skipped.push(`${item.name} — no photo could be downloaded`);
        continue;
      }
      included.push(item.name);
      if (itemIds.length === 1) singleFilename = `${base}.zip`;
    } else {
      const listing = item
        ? await prisma.listing.findFirst({
            where: { itemId: item.id, status: { not: "ENDED" } },
            orderBy: { createdAt: "desc" },
            include: { marketplace: true },
          })
        : null;
      if (!item || !listing) {
        skipped.push(`${label} — no live listing to build a kit from`);
        continue;
      }

      const format = formatForMarketplace(listing.marketplace.name);
      const draftInput: DraftItemInput = {
        name: item.name,
        category: item.category,
        attributes: (item.attributes ?? {}) as Record<string, string | number>,
        conditionNotes: item.conditionNotes,
        provenance: item.provenance,
        fiftyYearsOld: item.fiftyYearsOld,
        photos: item.photos.map((photo) => ({ publicId: photo.publicId, format: photo.format })),
      };
      const built = buildListingDraft(format, draftInput);
      const packageText = buildPackageText({
        marketplaceName: listing.marketplace.name,
        price: Number(listing.price),
        currency: listing.currency,
        format,
        draft: built,
      });

      const folder = zip.folder(`${slugItem(item.name)}-${listing.id.slice(0, 4)}`)!;
      folder.file("listing.txt", packageText);
      let packed = 0;
      for (const [index, url] of built.photoUrls.entries()) {
        const name = `photo-${index + 1}.jpg`;
        if (url === null) {
          skipped.push(`${item.name}: ${name} — photo URL unavailable`);
          continue;
        }
        const bytes = await fetchPhotoBytes(url);
        if (bytes === null) {
          skipped.push(`${item.name}: ${name} — could not be downloaded`);
          continue;
        }
        folder.file(name, bytes);
        packed += 1;
      }
      if (packed === 0 && built.photoUrls.length === 0) {
        skipped.push(`${item.name} — the listing has no photos`);
        continue;
      }
      included.push(item.name);
      if (itemIds.length === 1) {
        singleFilename = `${slugItem(item.name)}-${listing.marketplace.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}.zip`;
      }
    }
  }

  if (included.length === 0) return null;

  if (itemIds.length > 1 || singleFilename === null) {
    const manifest = [
      `INCLUDED (${included.length})`,
      ...included.map((name) => `  ${name}`),
      "",
      `SKIPPED (${skipped.length})`,
      ...skipped,
    ].join("\n");
    zip.file("manifest.txt", manifest);
  } else if (skipped.length > 0) {
    // A single-piece selection can still carry skipped photo notes.
    zip.file(
      "manifest.txt",
      [`NOTES (${skipped.length})`, ...skipped].join("\n")
    );
  }

  return {
    filename: singleFilename ?? (kind === "photos-zip" ? "antiques-photos-export.zip" : "antiques-listing-kit.zip"),
    bytes: await zip.generateAsync({ type: "nodebuffer" }),
  };
}
