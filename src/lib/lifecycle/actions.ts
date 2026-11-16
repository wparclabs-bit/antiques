"use server";

import { revalidateItemPages } from "@/lib/revalidate";
import { prisma } from "@/lib/db";
import { requireOwner, requireUser } from "@/lib/auth/session";
import { STATE_ORDER } from "./lifecycle";
import { transitionItemState } from "./write-service";
import { getRequestId } from "@/lib/request-id";
import { CatalogStateError, GateExportBlockedError, ValidationError } from "@/lib/catalog/errors";
import {
  destroyItemPhoto,
  isPhotoStorageConfigured,
  photoVariantUrl,
  PhotoStorageError,
  photoUploadProblem,
  uploadCertificateScan,
  type StoredPhoto,
} from "@/lib/photos/cloudinary";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";
import { getSale, type SaleView } from "@/lib/sales/actions";

export type ActionState = { error: string | null };


// The selling steps of the lifecycle: Cataloged -> Listed -> Reserved ->
// Shipped-by-way-of-Sold. The gates live in the write service (Phase 4,
// PR 4.3) — this adapter keeps the form's two special-cased answers: SOLD
// and unknown steps never reach the service, because their messages point
// at cockpit places, not API endpoints.
export async function transitionItem(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  const to = String(formData.get("to") ?? "");

  if (to !== "LISTED" && to !== "RESERVED" && to !== "SHIPPED") {
    if (to === "SOLD") {
      return {
        error:
          "Recording the sale marks an item Sold — record the sale (price, marketplace, date) on its page.",
      };
    }
    return { error: "Unknown lifecycle step." };
  }

  try {
    const result = await transitionItemState(
      { kind: "user", user },
      itemId,
      to,
      { requestId: await getRequestId() }
    );
    if (result === null) return { error: "Item not found." };
    return { error: null };
  } catch (error) {
    if (error instanceof CatalogStateError || error instanceof GateExportBlockedError || error instanceof ValidationError) {
      return { error: error.message };
    }
    throw error;
  }
}

const MAX_CERTIFICATE_NUMBER_LENGTH = 100;

// Records Export Clearance evidence (GLOSSARY.md: SKBCB). The certificate
// number is required; a scan may follow on a later sitting — the gate stays
// closed until both are on record. A new scan replaces the stored one, and
// the replaced original is cleaned up on Cloudinary best effort.
export async function recordSkbcb(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireUser();

  const itemId = String(formData.get("itemId") ?? "");
  const certificateNumber = String(formData.get("certificateNumber") ?? "").trim();
  const scanEntry = formData.get("scan");
  const scan = scanEntry instanceof File && scanEntry.size > 0 ? scanEntry : null;

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) {
    return { error: "Item not found." };
  }

  if (certificateNumber === "") {
    return { error: "Enter the certificate number from the SKBCB letter." };
  }
  if (certificateNumber.length > MAX_CERTIFICATE_NUMBER_LENGTH) {
    return { error: "That certificate number looks too long — check it again." };
  }

  let storedScan: StoredPhoto | null = null;
  if (scan) {
    const problem = photoUploadProblem([scan]);
    if (problem) {
      return { error: problem };
    }
    if (!isPhotoStorageConfigured()) {
      return {
        error: "Photo storage is not configured yet — see README (Cloudinary).",
      };
    }
    try {
      storedScan = await uploadCertificateScan(scan);
    } catch (error) {
      return {
        error:
          error instanceof PhotoStorageError
            ? error.message
            : "Uploading the scan failed — please try again.",
      };
    }
  }

  await prisma.item.update({
    where: { id: itemId },
    data: {
      skbcbCertificateNumber: certificateNumber,
      ...(storedScan
        ? {
            skbcbScanPublicId: storedScan.publicId,
            skbcbScanFormat: storedScan.format,
          }
        : {}),
    },
  });

  if (storedScan && item.skbcbScanPublicId) {
    await destroyItemPhoto(item.skbcbScanPublicId);
  }

  revalidateItemPages(itemId);
  return { error: null };
}

// One row of the needs-clearance checklist: a 50+ flagged item whose SKBCB
// is not fully recorded (number and scan). Exists to drive BPCB/BPK
// assessment batches (spec: start early — the app tracks certificates, it
// cannot obtain them).
export type ClearanceNeededItem = {
  id: string;
  name: string;
  category: ItemCategory;
  state: ItemState;
  thumbnailUrl: string | null;
  hasCertificateNumber: boolean;
  hasScan: boolean;
};

export async function listNeedsClearance(): Promise<ClearanceNeededItem[]> {
  await requireUser();

  const items = await prisma.item.findMany({
    where: {
      fiftyYearsOld: true,
      OR: [{ skbcbCertificateNumber: null }, { skbcbScanPublicId: null }],
    },
    orderBy: { updatedAt: "desc" },
    include: { photos: { orderBy: { position: "asc" }, take: 1 } },
  });

  return items.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    state: item.state,
    thumbnailUrl: item.photos[0]
      ? photoVariantUrl(item.photos[0], "thumbnail")
      : null,
    hasCertificateNumber: item.skbcbCertificateNumber !== null,
    hasScan: item.skbcbScanPublicId !== null,
  }));
}

export type LifecycleHistoryView = {
  events: { id: string; state: ItemState; at: Date }[];
  sale: SaleView | null;
};

// The Item's lifecycle history (ticket 07): every state the Item has
// entered, oldest first, plus — for the Owner — the sale record that
// marked it Sold. The states themselves the whole family sees (the state
// badge always was public); the sale line is finance and stays with the
// Owner, like every read in the sales module.
export async function getItemHistory(
  itemId: string
): Promise<LifecycleHistoryView> {
  await requireUser();

  const events = await prisma.lifecycleEvent.findMany({
    where: { itemId },
    orderBy: { createdAt: "asc" },
  });
  // The rows arrive time-ordered. Sorting by state order — which the
  // forward-only machine guarantees is the true sequence — keeps that time
  // order (Array#sort is stable) and breaks same-millisecond ties
  // deterministically.
  events.sort(
    (a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state)
  );

  return {
    events: events.map((event) => ({
      id: event.id,
      state: event.state,
      at: event.createdAt,
    })),
    sale: await getSale(itemId),
  };
}
