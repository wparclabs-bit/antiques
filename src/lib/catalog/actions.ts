"use server";

import { redirect } from "next/navigation";
import { revalidateItemPages } from "@/lib/revalidate";
import {
  getItem as serviceGetItem,
  listItems as serviceListItems,
  type ItemDetail,
  type ItemFilters,
  type ItemListItem,
} from "@/lib/catalog/service";
import {
  addItemPhotos,
  createItemDraft,
  deleteItemDraft,
  removeItemPhoto,
  updateItemRecord,
} from "@/lib/catalog/write-service";
import { bindLogger } from "@/lib/logger";
import { getRequestId } from "@/lib/request-id";
import { prisma } from "@/lib/db";
import { PhotoCapError, CatalogStateError, ValidationError } from "@/lib/catalog/errors";
import { requireOwner, requireUser } from "@/lib/auth/session";
import { validateItemForm, missingForCataloged } from "./validation";
import { canTransition } from "@/lib/lifecycle/lifecycle";
import type { Prisma } from "@/generated/prisma/client";

// Form actions return this so the page can show what went wrong.
export type ItemFormState = {
  error: string | null;
  fieldErrors: Record<string, string>;
};

export type ActionState = { error: string | null };

// What the catalog list shows for one Item. Cost and sale fields are
// family finance — visible to every signed-in family login (ADR-0003).
export type { ItemListItem } from "./service";
// Export Clearance status (GLOSSARY.md: SKBCB) — the certificate number and
// whether a scan is stored. `scanUrl` is null when photo storage is not
// configured, which says nothing about whether a scan exists: `hasScan` is
// the truth, the URL is only for display.
export type SkbcbStatus = {
  certificateNumber: string | null;
  hasScan: boolean;
  scanUrl: string | null;
};

export type { ItemDetail } from "./service";
export type { ItemFilters } from "./service";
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

// The Showcase address probe (nextSlug) and the photo-upload orchestration
// moved to the write service (Phase 4, PR 4.2) — both adapters share them.

export async function createItem(
  _prevState: ItemFormState,
  formData: FormData
): Promise<ItemFormState> {
  const user = await requireUser();

  const validated = validateItemForm(formData);
  if (!validated.ok) {
    return { error: "Some fields need attention.", fieldErrors: validated.fieldErrors };
  }

  try {
    const item = await createItemDraft(
      { kind: "user", user },
      validated.values,
      attachedPhotos(formData)
    );
    redirect(`/family/items/${item.id}`);
  } catch (error) {
    if (error instanceof ValidationError) {
      // Upload problems surface on the photos field, as before.
      return { error: "Some fields need attention.", fieldErrors: { photos: error.message } };
    }
    if (error instanceof CatalogStateError) {
      return { error: error.message, fieldErrors: {} };
    }
    throw error;
  }
}

// Photos can keep arriving after the record exists — the family catalogs in
// many sittings, camera in hand.
export async function addPhotos(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();

  const itemId = String(formData.get("itemId") ?? "");
  try {
    const result = await addItemPhotos({ kind: "user", user }, itemId, attachedPhotos(formData));
    if (result === null) return { error: "Item not found." };
    return { error: null };
  } catch (error) {
    if (error instanceof PhotoCapError || error instanceof ValidationError) {
      return { error: error.message };
    }
    if (error instanceof CatalogStateError) {
      return { error: error.message };
    }
    throw error;
  }
}

export async function removePhoto(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();

  const photoId = String(formData.get("photoId") ?? "");
  try {
    const result = await removeItemPhoto({ kind: "user", user }, photoId);
    if (result === null) return { error: "Photo not found." };
    return { error: null };
  } catch (error) {
    if (error instanceof CatalogStateError) {
      return { error: error.message };
    }
    throw error;
  }
}

// Editing the record. Cost basis is deliberately absent: it lives behind
// setCostBasis, so item edits never touch it. The gates (export-gate third
// seam, completeness lock, rename slug) live in the write service.
export async function updateItem(
  _prevState: ItemFormState,
  formData: FormData
): Promise<ItemFormState> {
  const user = await requireUser();

  const id = String(formData.get("id") ?? "");
  const validated = validateItemForm(formData);
  if (!validated.ok) {
    return { error: "Some fields need attention.", fieldErrors: validated.fieldErrors };
  }

  try {
    await updateItemRecord({ kind: "user", user }, id, { ...validated.values });
    redirect(`/family/items/${id}`);
  } catch (error) {
    if (error instanceof CatalogStateError) {
      return { error: error.message, fieldErrors: {} };
    }
    throw error;
  }
}

// Owner-only hard delete (Owner decision, 2026-11-05): DRAFTS ONLY. The
// Catalog is the family's archive and long-term price database
// (GLOSSARY.md: "Sold Items stay in the Catalog forever"), so deletion
// refuses every state past Draft — wrong sale data on sold pieces is
// mended through the archive-mending sale form, not deletion. The typed
// name is verified in the write service, on the server, so the form's
// disabled button is not the only gate.
export async function deleteItem(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  const confirmName = String(formData.get("confirmName") ?? "");

  try {
    const result = await deleteItemDraft({ kind: "user", user }, itemId, confirmName);
    if (result === null) return { error: "Item not found." };
    redirect("/family");
  } catch (error) {
    if (error instanceof CatalogStateError) {
      return { error: error.message };
    }
    throw error;
  }
}

export async function getItem(id: string): Promise<ItemDetail | null> {
  const user = await requireUser();
  const item = await serviceGetItem({ kind: "user", user }, id);
  if (!item) return null;
  return item;
}

export async function listItems(
  filters: ItemFilters = {}
): Promise<ItemListItem[]> {
  const user = await requireUser();
  const { data } = await serviceListItems({ kind: "user", user }, { ...filters });
  return data;
}
