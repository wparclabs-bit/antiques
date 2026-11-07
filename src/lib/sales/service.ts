import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { Principal } from "@/lib/catalog/service";
export type { Principal };

// The sold ledger across the whole catalog (Phase 3, PR 3.4): finance:read
// gates it, cursor pagination on (soldOn, id) — newest first, filters per
// file 03 §7, and the ETag derives from the returned page only.

function assertFinanceRead(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("finance:read")) {
    throw new ForbiddenError("This token lacks the finance:read scope.");
  }
}

export type SaleRow = {
  id: string;
  itemId: string;
  marketplaceId: string;
  price: number;
  currency: string;
  soldOn: Date;
};

export type ListSalesQuery = {
  marketplaceId?: string;
  soldOnFrom?: string;
  soldOnTo?: string;
  limit?: number;
  cursor?: string;
};

export type SaleLedgerPage = {
  data: SaleRow[];
  meta: { limit: number; hasMore: boolean; nextCursor: string | null };
};

export async function listSales(
  principal: Principal,
  query: ListSalesQuery = {}
): Promise<SaleLedgerPage> {
  assertFinanceRead(principal);

  const where: Prisma.SaleWhereInput = {};
  if (query.marketplaceId) where.marketplaceId = query.marketplaceId;
  const soldOn: Prisma.DateTimeFilter = {};
  if (query.soldOnFrom) soldOn.gte = new Date(`${query.soldOnFrom}T00:00:00.000Z`);
  if (query.soldOnTo) soldOn.lt = new Date(`${query.soldOnTo}T23:59:59.999Z`);
  if (Object.keys(soldOn).length > 0) where.soldOn = soldOn;

  const limit =
    query.limit === undefined ? undefined : Math.min(Math.max(1, query.limit), 100);

  const cursor = query.cursor
    ? (JSON.parse(
        Buffer.from(query.cursor, "base64url").toString("utf8")
      ) as { v: string; id: string })
    : null;
  if (cursor) {
    where.OR = [
      { soldOn: { lt: new Date(cursor.v) } },
      { soldOn: { equals: new Date(cursor.v) }, id: { lt: cursor.id } },
    ];
  }

  const rows = await prisma.sale.findMany({
    where,
    orderBy: [{ soldOn: "desc" }, { id: "desc" }],
    ...(limit !== undefined ? { take: limit + 1 } : {}),
  });

  const hasMore = limit !== undefined && rows.length > limit;
  const pageRows = hasMore && limit !== undefined ? rows.slice(0, limit) : rows;

  const data = pageRows.map((row) => ({
    id: row.id,
    itemId: row.itemId,
    marketplaceId: row.marketplaceId,
    price: Number(row.price),
    currency: row.currency,
    soldOn: row.soldOn,
  }));

  const lastRow = pageRows[pageRows.length - 1];
  return {
    data,
    meta: {
      limit: limit ?? data.length,
      hasMore,
      nextCursor:
        hasMore && lastRow
          ? Buffer.from(
              JSON.stringify({ v: lastRow.soldOn.toISOString(), id: lastRow.id }),
              "utf8"
            ).toString("base64url")
          : null,
    },
  };
}
