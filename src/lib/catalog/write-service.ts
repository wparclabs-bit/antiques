import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { revalidateItemPages } from "@/lib/revalidate";
import { bindLogger } from "@/lib/logger";
import { auditWrite } from "@/lib/api/audit";
import { weakEtag } from "@/lib/api/etag";
import {
  CatalogStateError,
  GateExportBlockedError,
  PhotoCapError,
  StaleMatchError,
  ValidationError,
} from "@/lib/catalog/errors";
import {
  missingForCataloged,
  validateItemValuesPatch,
  type ItemFormValues,
} from "@/lib/catalog/validation";
import {
  canTransition,
  exportGateBlocks,
  SKBCB_BLOCKED_MESSAGE,
} from "@/lib/lifecycle/lifecycle";
import { actorFrom, auditEventData } from "@/lib/api/audit";
import {
  destroyItemPhoto,
  isPhotoStorageConfigured,
  MAX_PHOTOS_PER_ITEM,
  PhotoStorageError,
  photoUploadProblem,
  uploadItemPhoto,
  type StoredPhoto,
} from "@/lib/photos/cloudinary";
import {
  itemDetailById,
  itemPhotosById,
  type ItemDetail,
  type ItemPhotoView,
  type Principal,
} from "@/lib/catalog/service";
import { slugifyName } from "@/lib/catalog/slug";
import type { ItemCategory } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";

// The catalog WRITE use-cases (Phase 4, PR 4.2 — extraction round 2). The
// v1 routes call these with a TOKEN principal; the FormData actions are
// thin adapters over the same functions (two adapters, one use-case layer
// — ADR-0005). The business rules live here ONCE: the state machine, the
// export gate's third seam, the completeness lock, the photo cap with its
// race cleanup.
//
// Audit rule (file 03 §11 vs the cockpit's history): the three lifecycle-ish
// mutations already audit USER rows through their action seams; the writes
// that never audited (create/edit/delete/photos) audit ONLY when the actor
// is a token — the cockpit's behavior stays byte-identical while every API
// write leaves its row. PR 4.3's extracted transitions/sales audit BOTH
// actor kinds, as those actions always did.

export type AuditContext = { requestId?: string | null; ip?: string | null };

function assertCatalogWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("catalog:write")) {
    throw new ForbiddenError("This token lacks the catalog:write scope.");
  }
}

function itemAttributes(item: { attributes: Prisma.JsonValue }) {
  return (item.attributes ?? {}) as Record<string, string | number>;
}

async function auditIfToken(
  principal: Principal,
  db: Prisma.TransactionClient,
  action: string,
  resource: string,
  before: unknown,
  after: unknown,
  ctx?: AuditContext
): Promise<void> {
  if (principal.kind !== "token") return;
  await auditWrite(db, {
    actorId: principal.row.id,
    action,
    resource,
    before,
    after,
    requestId: ctx?.requestId ?? null,
    ip: ctx?.ip ?? null,
  });
}

// The lifecycle-ish mutations audit BOTH actor kinds (PR 4.3): the
// cockpit's USER rows exactly as their actions always wrote them, the
// API's as TOKEN.
function auditRow(
  principal: Principal,
  action: string,
  resource: string,
  before: unknown,
  after: unknown,
  ctx?: AuditContext
) {
  return auditEventData(actorFrom(principal), {
    action,
    resource,
    before,
    after,
    requestId: ctx?.requestId ?? null,
    ip: ctx?.ip ?? null,
  });
}

// The Showcase address for a name: slugify it, then probe candidates in
// order (meja-bulet, meja-bulet-2, …). Moved here from the actions so both
// adapters share it — the unique constraint stays the race arbiter.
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

// Upload first, create nothing on failure — a half-recorded item with
// missing photos is worse than an error the family can retry. Moved here
// from the actions so the API upload route runs the same rules.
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
    return {
      stored: [],
      problem:
        error instanceof PhotoStorageError
          ? error.message
          : "Uploading photos failed — please try again.",
    };
  }
}

export async function createItemDraft(
  principal: Principal,
  values: ItemFormValues,
  photos: File[] = [],
  ctx?: AuditContext
): Promise<ItemDetail> {
  assertCatalogWrite(principal);

  const { stored, problem } = await uploadPhotos(photos);
  if (problem) throw new ValidationError(problem);

  const slug = await nextSlug(values.name);
  let created: { id: string };
  try {
    created = await prisma.$transaction(async (tx) => {
      const item = await tx.item.create({
        data: {
          name: values.name,
          nameAlt: values.nameAlt,
          slug,
          category: values.category,
          fiftyYearsOld: values.fiftyYearsOld,
          conditionNotes: values.conditionNotes,
          provenance: values.provenance,
          provenanceAlt: values.provenanceAlt,
          attributes: values.attributes,
          // The lifecycle history starts at birth (ticket 07): recorded as a
          // Draft on the day the record was made.
          lifecycleEvents: {
            create: { state: "DRAFT" },
          },
          photos: {
            create: stored.map((photo, index) => ({
              publicId: photo.publicId,
              format: photo.format,
              width: photo.width,
              height: photo.height,
              position: index + 1,
            })),
          },
        },
        select: { id: true },
      });
      await auditIfToken(
        principal,
        tx,
        "item.create",
        `Item:${item.id}`,
        undefined,
        { name: values.name, category: values.category },
        ctx
      );
      return item;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // The slug probe's race arbiter: two simultaneous creates picked the
      // same Showcase address. The loser retries.
      throw new CatalogStateError(
        "That Showcase address was just taken — try again."
      );
    }
    throw error;
  }

  revalidateItemPages(created.id);
  const detail = await itemDetailById(principal, created.id);
  if (!detail) {
    throw new CatalogStateError("The piece vanished right after it was created.");
  }
  return detail;
}

// The JSON-facing PATCH: `patch` is the raw body record — only the fields
// it SENT are validated (against the effective category) and written. The
// cockpit adapter sends the full validated form, which lands as an
// all-fields patch with identical behavior.
export async function updateItemRecord(
  principal: Principal,
  id: string,
  patch: Record<string, unknown>,
  options?: { ifMatch?: string } & AuditContext
): Promise<ItemDetail | null> {
  assertCatalogWrite(principal);

  const existing = await prisma.item.findUnique({
    where: { id },
    include: { _count: { select: { photos: true } } },
  });
  if (!existing) return null;

  if (options?.ifMatch !== undefined && options.ifMatch !== weakEtag({ updatedAt: existing.updatedAt })) {
    throw new StaleMatchError();
  }

  const validated = validateItemValuesPatch(
    patch,
    typeof patch.category === "string" && patch.category
      ? (patch.category as ItemCategory)
      : existing.category
  );
  if (!validated.ok) {
    throw new ValidationError(
      Object.entries(validated.fieldErrors)
        .map(([field, message]) => `${field}: ${message}`)
        .join("; ")
    );
  }
  const values = validated.values;

  const effective = {
    name: values.name ?? existing.name,
    category: values.category ?? existing.category,
    fiftyYearsOld: values.fiftyYearsOld !== undefined ? values.fiftyYearsOld : existing.fiftyYearsOld,
    attributes: values.attributes !== undefined ? values.attributes : itemAttributes(existing),
  };

  // The export gate's third seam (run-1 security audit): the 50+ flag is
  // request-writable, so the two activation-time checks alone can be
  // defeated by activating an international offer while the piece was
  // believed younger than 50 and flipping the flag afterwards. Any edit
  // that ends with the flag on must re-prove the gate while a live
  // international offer exists — the certificate, not the edit, decides
  // whether the offer may stand.
  if (effective.fiftyYearsOld) {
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
      throw new GateExportBlockedError(SKBCB_BLOCKED_MESSAGE);
    }
  }

  // Batch D: a piece past Draft is live data. An edit that would leave it
  // incomplete is refused, and an already-incomplete piece refuses every
  // edit until the gaps fill — no new rule, one more seam.
  if (existing.state !== "DRAFT") {
    const missing = missingForCataloged({
      category: effective.category,
      attributes: effective.attributes,
      photoCount: existing._count.photos,
    });
    if (missing.length > 0) {
      throw new CatalogStateError(
        `Cataloged items must stay complete — missing: ${missing.join(", ")}. Fill the gaps or record the missing photo first.`
      );
    }
  }

  // Attributes are replaced wholesale when the patch sends them; a rename
  // also moves the Showcase address to the new name's slug.
  const data: Prisma.ItemUpdateInput = {};
  if (values.name !== undefined) {
    data.name = values.name;
    if (values.name !== existing.name) data.slug = await nextSlug(values.name);
  }
  if (values.nameAlt !== undefined) data.nameAlt = values.nameAlt;
  if (values.category !== undefined) data.category = values.category;
  if (values.fiftyYearsOld !== undefined) data.fiftyYearsOld = values.fiftyYearsOld;
  if (values.conditionNotes !== undefined) data.conditionNotes = values.conditionNotes;
  if (values.provenance !== undefined) data.provenance = values.provenance;
  if (values.provenanceAlt !== undefined) data.provenanceAlt = values.provenanceAlt;
  if (values.attributes !== undefined) data.attributes = values.attributes;

  const patchedKeys = Object.keys(patch);
  const before = Object.fromEntries(
    patchedKeys.map((key) => [key, (existing as unknown as Record<string, unknown>)[key]])
  );
  const after = Object.fromEntries(
    patchedKeys.map((key) => [key, (values as Record<string, unknown>)[key]])
  );

  await prisma.$transaction(async (tx) => {
    await tx.item.update({ where: { id }, data });
    await auditIfToken(principal, tx, "item.update", `Item:${id}`, before, after, options);
  });

  revalidateItemPages(id);
  const detail = await itemDetailById(principal, id);
  if (!detail) {
    throw new CatalogStateError("The piece vanished while it was being edited.");
  }
  return detail;
}

// Owner-only hard delete in the cockpit (Owner decision, 2026-11-05); one
// role (ADR-0003), so catalog:write is the API's equivalent gate. DRAFTS
// ONLY — the Catalog is the archive. Satellites cascade per the schema;
// the Cloudinary originals are destroyed best effort AFTER the row is gone.
export async function deleteItemDraft(
  principal: Principal,
  id: string,
  confirmName: string,
  ctx?: AuditContext
): Promise<{ ok: true } | null> {
  assertCatalogWrite(principal);

  const item = await prisma.item.findUnique({
    where: { id },
    include: { photos: { select: { publicId: true } } },
  });
  if (!item) return null;

  if (item.state !== "DRAFT") {
    throw new CatalogStateError(
      `Only a Draft can be deleted — this piece is ${item.state.toLowerCase()}. Cataloged pieces and beyond are the family's archive and stay in the Catalog forever.`
    );
  }
  if (confirmName !== item.name) {
    throw new CatalogStateError("Type the piece's name exactly to confirm the deletion.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.item.delete({ where: { id } });
    await auditIfToken(
      principal,
      tx,
      "item.delete",
      `Item:${id}`,
      { name: item.name, state: item.state },
      undefined,
      ctx
    );
  });
  for (const photo of item.photos) {
    await destroyItemPhoto(photo.publicId);
  }
  if (item.skbcbScanPublicId) {
    await destroyItemPhoto(item.skbcbScanPublicId);
  }

  revalidateItemPages(id);
  return { ok: true };
}

export async function addItemPhotos(
  principal: Principal,
  itemId: string,
  files: File[],
  ctx?: AuditContext
): Promise<ItemPhotoView[] | null> {
  assertCatalogWrite(principal);

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { _count: { select: { photos: true } } },
  });
  if (!item) return null;

  if (files.length === 0) {
    throw new ValidationError("Choose at least one photo to upload.");
  }

  // An Item keeps at most ten photos, across all sittings. The pre-check
  // refuses before any network I/O; the transaction re-checks (Batch E).
  const remaining = MAX_PHOTOS_PER_ITEM - item._count.photos;
  if (remaining <= 0) {
    throw new PhotoCapError("This item already has 10 photos — remove one before adding another.");
  }
  if (files.length > remaining) {
    throw new PhotoCapError(`An item can have up to 10 photos — only ${remaining} more fit on this one.`);
  }

  const { stored, problem } = await uploadPhotos(files);
  if (problem) throw new ValidationError(problem);

  try {
    await prisma.$transaction(async (tx) => {
      const count = await tx.photo.count({ where: { itemId } });
      if (count + stored.length > MAX_PHOTOS_PER_ITEM) {
        throw new PhotoCapError(
          "An item can have up to 10 photos — the space filled while you were uploading; remove one and try again."
        );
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
      await auditIfToken(principal, tx, "item.photos.add", `Item:${itemId}`, undefined, { added: stored.length }, ctx);
    });
  } catch (error) {
    if (error instanceof PhotoCapError) {
      // Best-effort cleanup of ONLY the photos uploaded in this call —
      // pre-existing rows are nobody's orphans. This loop never throws.
      for (const photo of stored) {
        try {
          await destroyItemPhoto(photo.publicId);
        } catch {
          // best-effort by design
        }
      }
    }
    throw error;
  }

  revalidateItemPages(itemId);
  const photos = await itemPhotosById(principal, itemId);
  if (!photos) {
    throw new CatalogStateError("The piece vanished while photos were being added.");
  }
  return photos;
}

export async function removeItemPhoto(
  principal: Principal,
  photoId: string,
  ctx?: AuditContext
): Promise<{ ok: true } | null> {
  assertCatalogWrite(principal);

  const photo = await prisma.photo.findUnique({
    where: { id: photoId },
    include: { item: { include: { _count: { select: { photos: true } } } } },
  });
  if (!photo) return null;

  // Batch D: a live (non-DRAFT) piece keeps at least one photo — add the
  // replacement, then remove this one. SOLD pieces are the deliberate
  // exception: cleanup there is a same-principal archive choice.
  if (
    photo.item.state !== "DRAFT" &&
    photo.item.state !== "SOLD" &&
    photo.item._count.photos <= 1
  ) {
    throw new CatalogStateError(
      "A live catalog item keeps at least one photo — add the replacement before removing this one."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.photo.delete({ where: { id: photoId } });
    await auditIfToken(
      principal,
      tx,
      "item.photos.remove",
      `Photo:${photoId}`,
      { itemId: photo.itemId, publicId: photo.publicId },
      undefined,
      ctx
    );
  });
  await destroyItemPhoto(photo.publicId);

  revalidateItemPages(photo.itemId);
  return { ok: true };
}

export async function reorderItemPhotos(
  principal: Principal,
  itemId: string,
  photoIds: string[],
  ctx?: AuditContext
): Promise<ItemPhotoView[] | null> {
  assertCatalogWrite(principal);

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true },
  });
  if (!item) return null;

  const photos = await prisma.photo.findMany({
    where: { itemId },
    select: { id: true },
  });
  const existingIds = photos.map((photo) => photo.id).sort();
  const sentIds = [...photoIds].sort();
  const exactMatch =
    existingIds.length === sentIds.length &&
    existingIds.every((id, index) => id === sentIds[index]);
  if (!exactMatch) {
    throw new ValidationError(
      "The photo list doesn't match this item's photos — GET them and send every id exactly once."
    );
  }

  await prisma.$transaction(async (tx) => {
    for (const [index, id] of photoIds.entries()) {
      await tx.photo.update({ where: { id }, data: { position: index + 1 } });
    }
    await auditIfToken(principal, tx, "item.photos.reorder", `Item:${itemId}`, undefined, { photoIds }, ctx);
  });

  revalidateItemPages(itemId);
  const ordered = await itemPhotosById(principal, itemId);
  if (!ordered) {
    throw new CatalogStateError("The piece vanished while photos were being reordered.");
  }
  return ordered;
}

// The Draft → Cataloged step (Phase 4, PR 4.3 — extracted from the action
// so the transitions endpoint can route CATALOGED through the SAME
// completeness gate). A Draft may be as partial as the family's knowledge;
// this is the gate that demands the complete record before the Item counts
// as Cataloged. The friendly pre-check is the fast path; the transaction
// re-reads and refuses (Batch E), so state + history + audit commit
// together or not at all. Both actor kinds audit, as the action always did.
export async function markItemCataloged(
  principal: Principal,
  itemId: string,
  ctx?: AuditContext
): Promise<ItemDetail | null> {
  assertCatalogWrite(principal);
  const requestId = ctx?.requestId ?? null;
  const log = bindLogger("catalog", requestId);

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { _count: { select: { photos: true } } },
  });
  if (!item) return null;

  if (!canTransition(item.state, "CATALOGED")) {
    throw new CatalogStateError(`Only a Draft can be marked Cataloged — this one is ${item.state}.`);
  }

  const missing = missingForCataloged({
    category: item.category,
    attributes: itemAttributes(item),
    photoCount: item._count.photos,
  });
  if (missing.length > 0) {
    log.warn("item.catalog.refused", { itemId, missing });
    throw new CatalogStateError(`Still needed before this can be Cataloged: ${missing.join(", ")}.`);
  }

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
      const stillMissing = missingForCataloged({
        category: fresh.category,
        attributes: itemAttributes(fresh),
        photoCount: fresh._count.photos,
      });
      if (stillMissing.length > 0) {
        throw new CatalogStateError(
          `Still needed before this can be Cataloged: ${stillMissing.join(", ")}.`
        );
      }
      await tx.item.update({
        where: { id: itemId },
        data: { state: "CATALOGED" },
      });
      await tx.lifecycleEvent.create({
        data: { itemId, state: "CATALOGED" },
      });
      await tx.auditEvent.create({
        data: auditRow(principal, "item.catalog", `Item:${itemId}`, { state: fresh.state }, { state: "CATALOGED" }, ctx),
      });
    });
  } catch (error) {
    if (error instanceof CatalogStateError) {
      log.warn("item.catalog.refused", { itemId, reason: error.message });
      throw error;
    }
    throw error;
  }
  log.info("item.cataloged", { itemId, actorId: principal.kind === "user" ? principal.user.id : principal.row.id });
  revalidateItemPages(itemId);
  const detail = await itemDetailById(principal, itemId);
  if (!detail) {
    throw new CatalogStateError("The piece vanished while it was being cataloged.");
  }
  return detail;
}
