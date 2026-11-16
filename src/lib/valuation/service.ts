import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import type { Principal } from "@/lib/catalog/service";
export type { Principal };

// The finance read surface (Phase 3, PR 3.4 — file 15 §1 slice 2).
// Comparables and valuations are the CONFIDENTIAL class (file 08 §3):
// finance:read is the gate, for tokens AND for the cockpit actions that
// delegate here.

function assertFinanceRead(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("finance:read")) {
    throw new ForbiddenError("This token lacks the finance:read scope.");
  }
}

export type ComparableRow = {
  id: string;
  itemId: string;
  source: string;
  url: string | null;
  soldOn: Date;
  price: number;
  currency: string;
  notes: string | null;
};

// null when the item itself does not exist (404 territory, distinct from
// an empty evidence list).
export async function listComparables(
  principal: Principal,
  itemId: string
): Promise<ComparableRow[] | null> {
  assertFinanceRead(principal);

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true },
  });
  if (!item) return null;

  const rows = await prisma.comparable.findMany({
    where: { itemId },
    orderBy: { soldOn: "desc" },
  });
  return rows.map((row) => ({
    id: row.id,
    itemId: row.itemId,
    source: row.source,
    url: row.url,
    soldOn: row.soldOn,
    price: Number(row.price),
    currency: row.currency,
    notes: row.notes,
  }));
}

export type ValuationRow = {
  id: string;
  itemId: string;
  minPrice: number;
  maxPrice: number;
  currency: string;
  setByName: string;
  setAt: Date;
};

export async function listValuations(
  principal: Principal,
  itemId: string
): Promise<ValuationRow[] | null> {
  assertFinanceRead(principal);

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true },
  });
  if (!item) return null;

  const rows = await prisma.valuation.findMany({
    where: { itemId },
    orderBy: { createdAt: "asc" },
    include: { setBy: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    itemId: row.itemId,
    minPrice: Number(row.minPrice),
    maxPrice: Number(row.maxPrice),
    currency: row.currency,
    // A token-attributed row (Phase 4) has no User — its label is the
    // token's name, carried on setByLabel.
    setByName: row.setBy?.name ?? row.setByLabel ?? "unknown",
    setAt: row.createdAt,
  }));
}
