"use server";

import { prisma } from "@/lib/db";
import { requireOwner, requireUser } from "@/lib/auth/session";
import { buildSoldSearchLinks } from "./search-links";
import { listComparables as serviceListComparables } from "@/lib/valuation/service";
import {
  addComparableEvidence,
  removeComparableEvidence,
  setValuationRange,
} from "@/lib/valuation/write-service";
import { CatalogStateError, GateExportBlockedError, ValidationError } from "@/lib/catalog/errors";
import { getRequestId } from "@/lib/request-id";
import type { Prisma } from "@/generated/prisma/client";

function itemAttributes(item: { attributes: Prisma.JsonValue }) {
  return (item.attributes ?? {}) as Record<string, string | number>;
}

async function loadItem(itemId: string) {
  return prisma.item.findUnique({ where: { id: itemId } });
}

// Pricing evidence and pricing judgment are family business (spec stories
// 13 and 15; ADR-0003): every signed-in family login records and reads
// them — signing in is the gate, like everywhere else.

export type ActionState = { error: string | null };

export type ComparableView = {
  id: string;
  source: string;
  url: string | null;
  soldOn: Date;
  price: number;
  currency: string;
  notes: string | null;
};

export type ValuationView = {
  current: {
    minPrice: number;
    maxPrice: number;
    currency: string;
    setAt: Date;
  } | null;
  history: {
    id: string;
    minPrice: number;
    maxPrice: number;
    currency: string;
    setAt: Date;
    setByName: string;
  }[];
};

// The field rules and the append-only writes live in the write service
// (Phase 4, PR 4.3); these adapters keep the form's error strings.
export async function addComparable(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  try {
    const result = await addComparableEvidence(
      { kind: "user", user },
      itemId,
      {
        source: String(formData.get("source") ?? ""),
        url: String(formData.get("url") ?? ""),
        soldOn: String(formData.get("soldOn") ?? ""),
        amount: String(formData.get("price") ?? ""),
        currency: String(formData.get("currency") ?? ""),
        notes: String(formData.get("notes") ?? ""),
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

export async function removeComparable(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireOwner();

  const comparableId = String(formData.get("comparableId") ?? "");
  try {
    const result = await removeComparableEvidence({ kind: "user", user }, comparableId);
    if (result === null) return { error: "Comparable not found." };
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

export async function setValuation(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireOwner();

  const itemId = String(formData.get("itemId") ?? "");
  try {
    const result = await setValuationRange(
      { kind: "user", user },
      itemId,
      {
        minAmount: String(formData.get("minPrice") ?? ""),
        maxAmount: String(formData.get("maxPrice") ?? ""),
        currency: String(formData.get("currency") ?? ""),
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

export async function getComparables(
  itemId: string
): Promise<ComparableView[]> {
  const user = await requireUser();

  // Phase 3 PR 3.4: delegates to the service (finance:read enforced for
  // token principals there; the cockpit keeps its requireUser gate).
  const rows = await serviceListComparables({ kind: "user", user }, itemId);
  return rows ?? [];
}

export async function getValuation(itemId: string): Promise<ValuationView> {
  await requireUser();

  const rows = await prisma.valuation.findMany({
    where: { itemId },
    orderBy: { createdAt: "desc" },
    include: { setBy: { select: { name: true } } },
  });

  const history = rows.map((row) => ({
    id: row.id,
    minPrice: Number(row.minPrice),
    maxPrice: Number(row.maxPrice),
    currency: row.currency,
    setAt: row.createdAt,
    // A token-attributed row (Phase 4) has no User — its label is the
    // token's name, carried on setByLabel.
    setByName: row.setBy?.name ?? row.setByLabel ?? "unknown",
  }));
  const latest = history[0];

  return {
    current: latest
      ? {
          minPrice: latest.minPrice,
          maxPrice: latest.maxPrice,
          currency: latest.currency,
          setAt: latest.setAt,
        }
      : null,
    history,
  };
}

export async function getSoldSearchLinks(itemId: string) {
  // Part of the pricing toolkit (story 14 is an Owner story) — same gate as
  // the comparables card it feeds.
  await requireOwner();

  const item = await loadItem(itemId);
  if (!item) return null;

  return buildSoldSearchLinks({
    name: item.name,
    category: item.category,
    attributes: itemAttributes(item),
  });
}
