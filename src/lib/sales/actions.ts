"use server";

import { prisma } from "@/lib/db";
import { requireOwner, requireUser } from "@/lib/auth/session";
import { photoVariantUrl } from "@/lib/photos/cloudinary";
import { recordItemSale } from "@/lib/sales/write-service";
import { CatalogStateError, GateExportBlockedError, ValidationError } from "@/lib/catalog/errors";
import { getRequestId } from "@/lib/request-id";
import type { MarketplaceRegion } from "@/generated/prisma/enums";

// The Sale (ticket 07) is the recorded outcome of selling: the actual price
// and currency, the Marketplace it sold through, and the date. Recording it
// marks the Item Sold — the record and the Sold transition are one action,
// and the record stays in the Catalog forever, so the family's own
// sold-price history compounds with every sale. Every family login records
// and reads (ADR-0003: one role).

export type ActionState = { error: string | null };

export async function recordSale(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  try {
    const result = await recordItemSale(
      { kind: "user", user },
      itemId,
      {
        amount: String(formData.get("price") ?? "").trim(),
        currency: String(formData.get("currency") ?? "").trim(),
        marketplaceId: String(formData.get("marketplaceId") ?? ""),
        soldOn: String(formData.get("soldOn") ?? "").trim(),
      },
      { requestId: await getRequestId() }
    );
    if (result === null) return { error: "Item not found." };
    return { error: null };
  } catch (error) {
    if (error instanceof ValidationError) {
      // The actions failed fast on the first bad field — keep that string.
      return { error: error.fieldErrors ? Object.values(error.fieldErrors)[0] : error.message };
    }
    if (error instanceof CatalogStateError || error instanceof GateExportBlockedError) {
      return { error: error.message };
    }
    throw error;
  }
}

export type SaleView = {
  price: number;
  currency: string;
  soldOn: Date;
  marketplace: {
    id: string;
    name: string;
    region: MarketplaceRegion;
  };
};

// The Item's sale record, if it has one. Family finance, family eyes:
// every signed-in family login reads it (ADR-0003).
export async function getSale(itemId: string): Promise<SaleView | null> {
  await requireUser();

  const sale = await prisma.sale.findUnique({
    where: { itemId },
    include: { marketplace: true },
  });
  if (!sale) return null;

  return {
    price: Number(sale.price),
    currency: sale.currency,
    soldOn: sale.soldOn,
    marketplace: {
      id: sale.marketplace.id,
      name: sale.marketplace.name,
      region: sale.marketplace.region,
    },
  };
}

// ---------------------------------------------------------------------------
// The Sale log (ticket 10): every recorded sale in one place, newest first
// — the compounding price database made visible. A read, not a record:
// sales are recorded on the Item (recordSale), never here.
// ---------------------------------------------------------------------------

export type SaleLogEntryView = {
  itemId: string;
  itemName: string;
  // The first photo's 400px variant; null when the piece has no photos.
  thumbnailUrl: string | null;
  price: number;
  currency: string;
  soldOn: Date;
  marketplaceName: string;
};

export async function getSaleLog(): Promise<SaleLogEntryView[]> {
  await requireUser();

  const rows = await prisma.sale.findMany({
    orderBy: [{ soldOn: "desc" }, { createdAt: "desc" }],
    include: {
      marketplace: true,
      item: { include: { photos: { orderBy: { position: "asc" } } } },
    },
  });
  return rows.map((row) => ({
    itemId: row.itemId,
    itemName: row.item.name,
    thumbnailUrl:
      row.item.photos[0] !== undefined
        ? photoVariantUrl(row.item.photos[0], "thumbnail")
        : null,
    price: Number(row.price),
    currency: row.currency,
    soldOn: row.soldOn,
    marketplaceName: row.marketplace.name,
  }));
}
