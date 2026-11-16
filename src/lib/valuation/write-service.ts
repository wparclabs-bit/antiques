import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { auditEventData } from "@/lib/api/audit";
import { parseWireDate } from "@/lib/api/wire";
import { ValidationError } from "@/lib/catalog/errors";
import { MONEY_PATTERN, parseCurrencyCode } from "@/lib/catalog/display";
import type { Principal } from "@/lib/catalog/service";

// The pricing-evidence and valuation use-cases (Phase 4, PR 4.3 —
// extracted from the actions). Money writes pair catalog:write with
// finance:read (04's scope matrix); the comparable table is append-only
// evidence, the valuation table IS the history. The cockpit's rows
// attribute a USER; a scripted token has no User row, so its valuations
// carry setByLabel (the token's name) — one attribution column per actor
// kind, the same split as AuditEvent's actorType. Neither domain audited
// in the cockpit, so tokens audit and users do not.

export type AuditContext = { requestId?: string | null; ip?: string | null };

// Money writes pair catalog:write with finance:read (04's scope matrix).
function assertMoneyWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("catalog:write")) {
    throw new ForbiddenError("This token lacks the catalog:write scope.");
  }
  if (!principal.row.scopes.includes("finance:read")) {
    throw new ForbiddenError("This token lacks the finance:read scope.");
  }
}

const MAX_SOURCE_LENGTH = 200;
const MAX_URL_LENGTH = 500;
const MAX_NOTES_LENGTH = 500;
// The family records from Indonesia (UTC+7): a "today" sale posted before
// 07:00 WIB is still yesterday in UTC, so a sold date may sit up to 14 hours
// in the future without being a typo. Same rule as the sales module.
const FUTURE_DATE_SLACK_MS = 14 * 60 * 60 * 1000;

export type ComparableWire = {
  id: string;
  itemId: string;
  source: string;
  url: string | null;
  soldOn: Date;
  price: number;
  currency: string;
  notes: string | null;
};

export async function addComparableEvidence(
  principal: Principal,
  itemId: string,
  input: {
    source?: unknown;
    url?: unknown;
    soldOn?: unknown;
    amount?: unknown;
    currency?: unknown;
    notes?: unknown;
  },
  ctx?: AuditContext
): Promise<ComparableWire | null> {
  assertMoneyWrite(principal);

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) return null;

  const fieldErrors: Record<string, string> = {};
  const source = typeof input.source === "string" ? input.source.trim() : "";
  const url = typeof input.url === "string" ? input.url.trim() : "";
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  const amount = typeof input.amount === "string" ? input.amount.trim() : "";
  const currency = typeof input.currency === "string" ? parseCurrencyCode(input.currency.trim()) : null;
  const soldOn = parseWireDate(input.soldOn);

  if (!source || source.length > MAX_SOURCE_LENGTH) {
    fieldErrors.source = "Enter where the sale happened (e.g. eBay).";
  }
  if (notes.length > MAX_NOTES_LENGTH) {
    fieldErrors.notes = "Keep notes under 500 characters.";
  }
  if (url && (!/^https?:\/\/\S+$/.test(url) || url.length > MAX_URL_LENGTH)) {
    fieldErrors.url = "The link must start with http:// or https://.";
  }
  if (!soldOn) {
    fieldErrors.soldOn = "Enter the date the item sold (YYYY-MM-DD or an ISO instant).";
  } else if (soldOn.getTime() > Date.now() + FUTURE_DATE_SLACK_MS) {
    fieldErrors.soldOn = "The sold date cannot be in the future.";
  }
  if (!MONEY_PATTERN.test(amount)) {
    fieldErrors.amount = "Enter the sold price as a number, up to 2 decimals.";
  }
  if (!currency) {
    fieldErrors.currency = "Enter the 3-letter currency code, e.g. USD or EUR.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; "),
      fieldErrors
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.comparable.create({
      data: {
        itemId,
        source,
        url: url || null,
        soldOn: soldOn!,
        price: amount,
        currency: currency!,
        notes: notes || null,
      },
    });
    if (principal.kind === "token") {
      await tx.auditEvent.create({
        data: auditEventData({ actorType: "TOKEN", actorId: principal.row.id }, {
          action: "comparable.add",
          resource: `Comparable:${row.id}`,
          after: { itemId, source, price: amount, currency },
          requestId: ctx?.requestId ?? null,
          ip: ctx?.ip ?? null,
        }),
      });
    }
    return row;
  });

  revalidatePath(`/family/items/${itemId}`);
  return {
    id: created.id,
    itemId,
    source: created.source,
    url: created.url,
    soldOn: created.soldOn,
    price: Number(created.price),
    currency: created.currency,
    notes: created.notes,
  };
}

export async function removeComparableEvidence(
  principal: Principal,
  comparableId: string,
  ctx?: AuditContext
): Promise<{ itemId: string } | null> {
  assertMoneyWrite(principal);

  const comp = await prisma.comparable.findUnique({ where: { id: comparableId } });
  if (!comp) return null;

  await prisma.$transaction(async (tx) => {
    await tx.comparable.delete({ where: { id: comparableId } });
    if (principal.kind === "token") {
      await tx.auditEvent.create({
        data: auditEventData({ actorType: "TOKEN", actorId: principal.row.id }, {
          action: "comparable.remove",
          resource: `Comparable:${comparableId}`,
          before: { itemId: comp.itemId, source: comp.source },
          requestId: ctx?.requestId ?? null,
          ip: ctx?.ip ?? null,
        }),
      });
    }
  });
  revalidatePath(`/family/items/${comp.itemId}`);
  return { itemId: comp.itemId };
}

export type ValuationWire = {
  id: string;
  itemId: string;
  minPrice: number;
  maxPrice: number;
  currency: string;
  setByName: string | null;
  setAt: Date;
};

export async function setValuationRange(
  principal: Principal,
  itemId: string,
  input: { minAmount?: unknown; maxAmount?: unknown; currency?: unknown },
  ctx?: AuditContext
): Promise<ValuationWire | null> {
  assertMoneyWrite(principal);

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) return null;

  const fieldErrors: Record<string, string> = {};
  const minPrice = typeof input.minAmount === "string" ? input.minAmount.trim() : "";
  const maxPrice = typeof input.maxAmount === "string" ? input.maxAmount.trim() : "";
  const currency = typeof input.currency === "string" ? parseCurrencyCode(input.currency.trim()) : null;

  if (!MONEY_PATTERN.test(minPrice) || !MONEY_PATTERN.test(maxPrice)) {
    fieldErrors.amount = "Enter both prices as numbers, up to 2 decimals.";
  } else if (Number(maxPrice) < Number(minPrice)) {
    fieldErrors.amount = "The maximum must be at least the minimum.";
  }
  if (!currency) {
    fieldErrors.currency = "Enter the 3-letter currency code, e.g. USD or EUR.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; ")
    );
  }

  // Every set is a new row: the table IS the history (GLOSSARY.md). The
  // cockpit attributes the family login; a token labels itself instead.
  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.valuation.create({
      data: {
        itemId,
        minPrice,
        maxPrice,
        currency: currency!,
        ...(principal.kind === "user"
          ? { setById: principal.user.id }
          : { setByLabel: principal.row.name }),
      },
    });
    if (principal.kind === "token") {
      await tx.auditEvent.create({
        data: auditEventData({ actorType: "TOKEN", actorId: principal.row.id }, {
          action: "valuation.set",
          resource: `Item:${itemId}`,
          after: { minPrice, maxPrice, currency },
          requestId: ctx?.requestId ?? null,
          ip: ctx?.ip ?? null,
        }),
      });
    }
    return row;
  });

  revalidatePath(`/family/items/${itemId}`);
  return {
    id: created.id,
    itemId,
    minPrice: Number(created.minPrice),
    maxPrice: Number(created.maxPrice),
    currency: created.currency,
    setByName:
      principal.kind === "user" ? principal.user.name : principal.row.name,
    setAt: created.createdAt,
  };
}
