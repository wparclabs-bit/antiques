import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import type { Principal } from "@/lib/catalog/service";
export type { Principal };

// The flat listing list for the API (Phase 3, PR 3.4): catalog:read gates
// it — the floor mathematics stay in the cockpit's own getListings view.

export type ListingRow = {
  id: string;
  itemId: string;
  marketplaceId: string;
  marketplaceName: string;
  price: number;
  currency: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

// null when the item does not exist (404), distinct from an empty list.
export async function listItemListings(
  principal: Principal,
  itemId: string
): Promise<ListingRow[] | null> {
  if (principal.kind === "token" && !principal.row.scopes.includes("catalog:read")) {
    throw new ForbiddenError("This token lacks the catalog:read scope.");
  }

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true },
  });
  if (!item) return null;

  const rows = await prisma.listing.findMany({
    where: { itemId },
    include: { marketplace: true },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => ({
    id: row.id,
    itemId: row.itemId,
    marketplaceId: row.marketplaceId,
    marketplaceName: row.marketplace.name,
    price: Number(row.price),
    currency: row.currency,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}
