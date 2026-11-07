"use server";

import { redirect } from "next/navigation";
import { revalidateItemPages } from "@/lib/revalidate";
import { bindLogger } from "@/lib/logger";
import { getRequestId } from "@/lib/request-id";
import { prisma } from "@/lib/db";
import { PhotoCapError, CatalogStateError } from "@/lib/catalog/errors";
import { requireOwner, requireUser } from "@/lib/auth/session";
import { validateItemForm, missingForCataloged } from "./validation";
import { slugifyName } from "./slug";
import {
  canTransition,
  exportGateBlocks,
  INVENTORY_EXCLUDED_STATES,
  SKBCB_BLOCKED_MESSAGE,
} from "@/lib/lifecycle/lifecycle";
import {
  destroyItemPhoto,
  isPhotoStorageConfigured,
  MAX_PHOTOS_PER_ITEM,
  PhotoStorageError,
  photoUploadProblem,
  photoVariantUrl,
  uploadItemPhoto,
  type StoredPhoto,
} from "@/lib/photos/cloudinary";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

// Form actions return this so the page can show what went wrong.
export type ItemFormState = {
  error: string | null;
  fieldErrors: Record<string, string>;
};

export type ActionState = { error: string | null };

// What the catalog list shows for one Item. Cost and sale fields are
// family finance — visible to every signed-in family login (ADR-0003).
export type ItemListItem = {
  id: string;
  name: string;
  category: ItemCategory;
  state: ItemState;
  fiftyYearsOld: boolean;
  photoCount: number;
  thumbnailUrl: string | null;
  costBasisIdr: number | null;
  // The public address and the main story (data-out ticket 02): the Catalog
  // card's Share button deep-links WhatsApp with the piece's public page.
  slug: string | null;
  provenance: string | null;
  // The recorded sale (ticket 07), shown on Catalog cards so the family's
  // own sold prices are visible at a glance.
  sale: { price: number; currency: string; marketplaceName: string } | null;
};

// Export Clearance status (GLOSSARY.md: SKBCB) — the certificate number and
// whether a scan is stored. `scanUrl` is null when photo storage is not
// configured, which says nothing about whether a scan exists: `hasScan` is
// the truth, the URL is only for display.
export type SkbcbStatus = {
  certificateNumber: string | null;
  hasScan: boolean;
  scanUrl: string | null;
};

export type ItemDetail = {
  id: string;
  name: string;
  nameAlt: string | null;
  category: ItemCategory;
  state: ItemState;
  fiftyYearsOld: boolean;
  conditionNotes: string | null;
  provenance: string | null;
  provenanceAlt: string | null;
  costBasisIdr: number | null;
  attributes: Record<string, string | number>;
  photos: { id: string; url: string | null; position: number }[];
  skbcb: SkbcbStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type ItemFilters = {
  q?: string;
  category?: ItemCategory;
  state?: ItemState;
  view?: "catalog" | "inventory";
};

function itemAttributes(item: { attributes: Prisma.JsonValue }) {
  return (item.attributes ?? {}) as Record<string, string | number>;
}

// Every mutating action refreshes the item page and the catalog list. The
// clearance checklist is included because catalog writes can change the
// 50+ flag and SKBCB visibility changes with it.

function attachedPhotos(formData: FormData): File[] {
  return formData
    .getAll("photos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
}

// Upload first, create nothing on failure — a half-recorded item with
// missing photos is worse than an error the family can retry.
async function uploadPhotos(
  files: File[]
): Promise<{ stored: StoredPhoto[]; problem: string | null }> {
  const problem = photoUploadProblem(files);
  if (problem) return { stored: [], problem };

  if (files.length > 0 && !isPhotoStorageConfigured()) {
    return {
      stored: [],
      problem:
        "Photo storage is not configured yet — see README (Cloudinary).",
    };
  }

  try {
    const stored = await Promise.all(files.map((file) => uploadItemPhoto(file)));
    return { stored, problem: null };
  } catch (error) {
    // Surface Cloudinary's own message when we have it; hide raw network
    // noise behind the retry line.
    return {
      stored: [],
      problem:
        error instanceof PhotoStorageError
          ? error.message
          : "Uploading photos failed — please try again.",
    };
  }
}

// Cost basis is family finance: every signed-in family login may set it
// and see it. The signed-in check happens here on the server, like every
// action in the app.
const MAX_COST_BASIS_IDR = 2_000_000_000; // comfortably below Postgres int max

export async function setCostBasis(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  const raw = String(formData.get("costBasisIdr") ?? "").trim();

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) {
    return { error: "Item not found." };
  }

  if (raw === "") {
    await prisma.item.update({
      where: { id: itemId },
      data: { costBasisIdr: null },
    });
    revalidateItemPages(itemId);
    return { error: null };
  }

  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    return {
      error: "Enter the cost as a whole number of rupiah — 0 is allowed.",
    };
  }
  if (value > MAX_COST_BASIS_IDR) {
    return { error: "That amount is too large." };
  }

  await prisma.item.update({
    where: { id: itemId },
    data: { costBasisIdr: value },
  });
  revalidateItemPages(itemId);
  return { error: null };
}

// The Draft -> Cataloged step. A Draft may be as partial as the family's
// knowledge; this action is the gate that demands the complete record
// before the Item counts as Cataloged.
export async function catalogItem(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();

  const itemId = String(formData.get("itemId") ?? "");
  const requestId = await getRequestId();
  const log = bindLogger("catalog", requestId);
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { _count: { select: { photos: true } } },
  });
  if (!item) {
    return { error: "Item not found." };
  }

  if (!canTransition(item.state, "CATALOGED")) {
    return {
      error: `Only a Draft can be marked Cataloged — this one is ${item.state}.`,
    };
  }

  const missing = missingForCataloged({
    category: item.category,
    attributes: itemAttributes(item),
    photoCount: item._count.photos,
  });
  if (missing.length > 0) {
    log.warn("item.catalog.refused", { itemId, missing });
    return {
      error: `Still needed before this can be Cataloged: ${missing.join(", ")}.`,
    };
  }

  // Batch E: the completeness decision moves INSIDE the transaction — the
  // checks above are the friendly fast path, but a concurrent photo removal
  // or edit between them and the commit could strand an incomplete Cataloged
  // item. The transaction re-reads and refuses; state + history still commit
  // together or not at all (ticket 07).
  try {
    await prisma.$transaction(async (tx) => {
      const fresh = await tx.item.findUnique({
        where: { id: itemId },
        include: { _count: { select: { photos: true } } },
      });
      if (!fresh || !canTransition(fresh.state, "CATALOGED")) {
        throw new CatalogStateError(
          "Only a Draft can be marked Cataloged — this one changed meanwhile."
        );
      }
      const missing = missingForCataloged({
        category: fresh.category,
        attributes: itemAttributes(fresh),
        photoCount: fresh._count.photos,
      });
      if (missing.length > 0) {
        throw new CatalogStateError(
          `Still needed before this can be Cataloged: ${missing.join(", ")}.`
        );
      }
      await tx.item.update({
        where: { id: itemId },
        data: { state: "CATALOGED" },
      });
      await tx.lifecycleEvent.create({
        data: { itemId, state: "CATALOGED" },
      });
      // Phase 2: the audit row rides the same transaction — a rollback
      // takes it back, so the trail cannot lie (PR 8).
      await tx.auditEvent.create({
        data: {
          actorType: "USER",
          actorId: user.id,
          action: "item.catalog",
          resource: `Item:${itemId}`,
          before: { state: fresh.state },
          after: { state: "CATALOGED" },
          requestId,
        },
      });
    });
  } catch (error) {
    if (error instanceof CatalogStateError) {
      log.warn("item.catalog.refused", { itemId, reason: error.message });
      return { error: error.message };
    }
    throw error;
  }
  log.info("item.cataloged", { itemId, actorId: user.id });
  revalidateItemPages(itemId);
  return { error: null };
}

// The Showcase address for a name: slugify it, then probe candidates in
// order (meja-bulet, meja-bulet-2, meja-bulet-3…) until one is free — the
// same numbering firstFreeSlug uses, but each probe is an indexed lookup,
// so the cost scales with collisions, not with catalog size (the old scan
// loaded every slug in the database on every create and rename).
// Same race window as before: two simultaneous creates can still pick the
// same slug; the unique constraint is the arbiter (the loser's action fails
// with an error the form shows).
async function nextSlug(name: string): Promise<string> {
  const base = slugifyName(name) || "piece";
  if (!(await slugTaken(base))) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!(await slugTaken(candidate))) return candidate;
  }
}

async function slugTaken(candidate: string): Promise<boolean> {
  const row = await prisma.item.findUnique({
    where: { slug: candidate },
    select: { id: true },
  });
  return row !== null;
}

export async function createItem(
  _prevState: ItemFormState,
  formData: FormData
): Promise<ItemFormState> {
  await requireUser();

  const validated = validateItemForm(formData);
  if (!validated.ok) {
    return { error: "Some fields need attention.", fieldErrors: validated.fieldErrors };
  }

  const { stored: storedPhotos, problem: photoProblem } = await uploadPhotos(
    attachedPhotos(formData)
  );
  if (photoProblem) {
    return { error: "Some fields need attention.", fieldErrors: { photos: photoProblem } };
  }

  const item = await prisma.item.create({
    data: {
      name: validated.values.name,
      nameAlt: validated.values.nameAlt,
      slug: await nextSlug(validated.values.name),
      category: validated.values.category,
      fiftyYearsOld: validated.values.fiftyYearsOld,
      conditionNotes: validated.values.conditionNotes,
      provenance: validated.values.provenance,
      provenanceAlt: validated.values.provenanceAlt,
      attributes: validated.values.attributes,
      // The lifecycle history starts at birth (ticket 07): recorded as a
      // Draft on the day the record was made.
      lifecycleEvents: {
        create: { state: "DRAFT" },
      },
      photos: {
        create: storedPhotos.map((photo, index) => ({
          publicId: photo.publicId,
          format: photo.format,
          width: photo.width,
          height: photo.height,
          position: index + 1,
        })),
      },
    },
  });

  revalidateItemPages(item.id);
  redirect(`/family/items/${item.id}`);
}

// Photos can keep arriving after the record exists — the family catalogs in
// many sittings, camera in hand.
export async function addPhotos(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireUser();

  const itemId = String(formData.get("itemId") ?? "");
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { _count: { select: { photos: true } } },
  });
  if (!item) {
    return { error: "Item not found." };
  }

  const files = attachedPhotos(formData);
  if (files.length === 0) {
    return { error: "Choose at least one photo to upload." };
  }

  // An Item keeps at most ten photos, across all sittings.
  const remaining = MAX_PHOTOS_PER_ITEM - item._count.photos;
  if (remaining <= 0) {
    return { error: "This item already has 10 photos — remove one before adding another." };
  }
  if (files.length > remaining) {
    return {
      error: `An item can have up to 10 photos — only ${remaining} more fit on this one.`,
    };
  }

  const { stored, problem } = await uploadPhotos(files);
  if (problem) {
    return { error: problem };
  }

  // Batch E: the count check and the insert happen inside one transaction —
  // the pre-check above is only the cheap fast path; two simultaneous
  // uploads could both pass it. The network work (Cloudinary) already
  // happened BEFORE this transaction: network I/O never holds a DB slot.
  try {
    await prisma.$transaction(async (tx) => {
      const count = await tx.photo.count({ where: { itemId } });
      if (count + stored.length > MAX_PHOTOS_PER_ITEM) {
        throw new PhotoCapError();
      }
      await tx.photo.createMany({
        data: stored.map((photo, index) => ({
          itemId,
          publicId: photo.publicId,
          format: photo.format,
          width: photo.width,
          height: photo.height,
          position: count + 1 + index,
        })),
      });
    });
  } catch (error) {
    if (error instanceof PhotoCapError) {
      // Best-effort cleanup of ONLY the photos uploaded in this call —
      // pre-existing rows are nobody's orphans. Reconciliation reports any
      // stray the cleanup misses; this loop never throws.
      for (const photo of stored) {
        try {
          await destroyItemPhoto(photo.publicId);
        } catch {
          // best-effort by design
        }
      }
      return {
        error:
          "An item can have up to 10 photos — the space filled while you were uploading; remove one and try again.",
      };
    }
    throw error;
  }

  revalidateItemPages(itemId);
  return { error: null };
}

export async function removePhoto(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireUser();

  const photoId = String(formData.get("photoId") ?? "");
  const photo = await prisma.photo.findUnique({
    where: { id: photoId },
    include: { item: { include: { _count: { select: { photos: true } } } } },
  });
  if (!photo) {
    return { error: "Photo not found." };
  }

  // Batch D: a live (non-DRAFT) piece keeps at least one photo — add the
  // replacement, then remove this one. SOLD pieces are the deliberate
  // exception: cleanup there is a same-principal archive choice, and
  // completeness guards nothing once the piece is sold.
  if (
    photo.item.state !== "DRAFT" &&
    photo.item.state !== "SOLD" &&
    photo.item._count.photos <= 1
  ) {
    return {
      error:
        "A live catalog item keeps at least one photo — add the replacement before removing this one.",
    };
  }

  await prisma.photo.delete({ where: { id: photoId } });
  await destroyItemPhoto(photo.publicId);

  revalidateItemPages(photo.itemId);
  return { error: null };
}

// Editing the record. Cost basis is deliberately absent: it lives behind
// setCostBasis, so item edits never touch it.
export async function updateItem(
  _prevState: ItemFormState,
  formData: FormData
): Promise<ItemFormState> {
  await requireUser();

  const id = String(formData.get("id") ?? "");
  const validated = validateItemForm(formData);
  if (!validated.ok) {
    return { error: "Some fields need attention.", fieldErrors: validated.fieldErrors };
  }

  const existing = await prisma.item.findUnique({
    where: { id },
    include: { _count: { select: { photos: true } } },
  });
  if (!existing) {
    return { error: "Item not found.", fieldErrors: {} };
  }

  // The export gate's third seam (run-1 security audit): the 50+ flag is
  // request-writable, so the two activation-time checks alone can be
  // defeated by activating an international offer while the piece was
  // believed younger than 50 and flipping the flag afterwards. Any edit
  // that ends with the flag on must re-prove the gate while a live
  // international offer exists — the certificate, not the edit form,
  // decides whether the offer may stand.
  if (validated.values.fiftyYearsOld) {
    const liveInternational = await prisma.listing.findFirst({
      where: {
        itemId: id,
        status: "ACTIVE",
        marketplace: { region: "INTERNATIONAL" },
      },
      select: { id: true },
    });
    if (
      liveInternational &&
      exportGateBlocks({
        fiftyYearsOld: true,
        skbcbCertificateNumber: existing.skbcbCertificateNumber,
        skbcbScanPublicId: existing.skbcbScanPublicId,
      })
    ) {
      return { error: SKBCB_BLOCKED_MESSAGE, fieldErrors: {} };
    }
  }

  // Batch D (the flagged behavior change): a piece past Draft is live data.
  // An edit that would leave it incomplete is refused, and an
  // already-incomplete piece refuses every edit until the gaps fill — the
  // export gate's third-seam pattern, applied to completeness.
  // missingForCataloged is reused; no new rule, one more seam.
  if (existing.state !== "DRAFT") {
    const missing = missingForCataloged({
      category: validated.values.category,
      attributes: validated.values.attributes,
      photoCount: existing._count.photos,
    });
    if (missing.length > 0) {
      return {
        error: `Cataloged items must stay complete — missing: ${missing.join(", ")}. Fill the gaps or record the missing photo first.`,
        fieldErrors: {},
      };
    }
  }

  // Attributes are replaced wholesale: they follow the (possibly changed)
  // category template, and the edit form always prefills every template
  // field — so nothing the family entered can silently vanish. A rename
  // also moves the Showcase address to the new name's slug.
  await prisma.item.update({
    where: { id },
    data: {
      name: validated.values.name,
      nameAlt: validated.values.nameAlt,
      category: validated.values.category,
      fiftyYearsOld: validated.values.fiftyYearsOld,
      conditionNotes: validated.values.conditionNotes,
      provenance: validated.values.provenance,
      provenanceAlt: validated.values.provenanceAlt,
      attributes: validated.values.attributes,
      ...(validated.values.name !== existing.name
        ? { slug: await nextSlug(validated.values.name) }
        : {}),
    },
  });

  revalidateItemPages(id);
  redirect(`/family/items/${id}`);
}

// Owner-only hard delete (Owner decision, 2026-11-05): DRAFTS ONLY. The
// Catalog is the family's archive and long-term price database
// (GLOSSARY.md: "Sold Items stay in the Catalog forever"), so the action
// refuses every state past Draft — wrong sale data on sold pieces is mended
// through the archive-mending sale form, not deletion. The typed name is
// verified here on the server too, so the form's disabled button is not the
// only gate. Satellites (photos, listings, sale, comparables, valuations,
// social posts, lifecycle events) cascade per the schema; the Cloudinary
// originals are destroyed best effort AFTER the row is gone, exactly like
// removePhoto — a failed destroy never blocks the deletion.
export async function deleteItem(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  const confirmName = String(formData.get("confirmName") ?? "");

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { photos: { select: { publicId: true } } },
  });
  if (!item) {
    return { error: "Item not found." };
  }

  if (item.state !== "DRAFT") {
    return {
      error: `Only a Draft can be deleted — this piece is ${item.state.toLowerCase()}. Cataloged pieces and beyond are the family's archive and stay in the Catalog forever.`,
    };
  }

  if (confirmName !== item.name) {
    return { error: "Type the piece's name exactly to confirm the deletion." };
  }

  await prisma.item.delete({ where: { id: itemId } });
  for (const photo of item.photos) {
    await destroyItemPhoto(photo.publicId);
  }
  if (item.skbcbScanPublicId) {
    await destroyItemPhoto(item.skbcbScanPublicId);
  }

  revalidateItemPages(itemId);
  redirect("/family");
}

export async function getItem(id: string): Promise<ItemDetail | null> {
  await requireUser();

  const item = await prisma.item.findUnique({
    where: { id },
    include: { photos: { orderBy: { position: "asc" } } },
  });
  if (!item) return null;

  return {
    id: item.id,
    name: item.name,
    nameAlt: item.nameAlt,
    category: item.category,
    state: item.state,
    fiftyYearsOld: item.fiftyYearsOld,
    conditionNotes: item.conditionNotes,
    provenance: item.provenance,
    provenanceAlt: item.provenanceAlt,
    costBasisIdr: item.costBasisIdr,
    attributes: itemAttributes(item),
    photos: item.photos.map((photo) => ({
      id: photo.id,
      url: photoVariantUrl(photo, "display"),
      position: photo.position,
    })),
    skbcb: {
      certificateNumber: item.skbcbCertificateNumber,
      hasScan: item.skbcbScanPublicId !== null,
      scanUrl:
        item.skbcbScanPublicId && item.skbcbScanFormat
          ? photoVariantUrl(
              { publicId: item.skbcbScanPublicId, format: item.skbcbScanFormat },
              "display"
            )
          : null,
    },
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function listItems(
  filters: ItemFilters = {}
): Promise<ItemListItem[]> {
  await requireUser();

  const where: Prisma.ItemWhereInput = {};
  const q = filters.q?.trim();
  if (q) {
    // A keyword matches anywhere the family would look for it: the name,
    // the category attributes (brand, material, artist…), condition notes,
    // and provenance.
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { attributes: { string_contains: q } },
      { conditionNotes: { contains: q, mode: "insensitive" } },
      { provenance: { contains: q, mode: "insensitive" } },
    ];
  }
  if (filters.category) {
    where.category = filters.category;
  }

  // State and view combine: e.g. Inventory + Draft means "draft items we
  // still own" (an AND — a Sold item is out of Inventory no matter what).
  const stateFilter: Prisma.EnumItemStateFilter = {};
  if (filters.state) {
    stateFilter.equals = filters.state;
  }
  if (filters.view === "inventory") {
    // Inventory = what the family still owns (one definition, lifecycle.ts).
    stateFilter.notIn = INVENTORY_EXCLUDED_STATES;
  }
  if (stateFilter.equals !== undefined || stateFilter.notIn !== undefined) {
    where.state = stateFilter;
  }

  const items = await prisma.item.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { photos: true } },
      photos: { orderBy: { position: "asc" }, take: 1 },
      sale: { include: { marketplace: true } },
    },
  });

  return items.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    state: item.state,
    fiftyYearsOld: item.fiftyYearsOld,
    photoCount: item._count.photos,
    thumbnailUrl: item.photos[0]
      ? photoVariantUrl(item.photos[0], "thumbnail")
      : null,
    costBasisIdr: item.costBasisIdr,
    slug: item.slug,
    provenance: item.provenance,
    sale: item.sale
      ? {
            price: Number(item.sale.price),
            currency: item.sale.currency,
            marketplaceName: item.sale.marketplace.name,
          }
        : null,
  }));
}
