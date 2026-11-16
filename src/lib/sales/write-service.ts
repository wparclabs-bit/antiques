import { ForbiddenError } from "@/lib/auth/errors";
import { Prisma, type Sale } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { revalidateItemPages } from "@/lib/revalidate";
import { actorFrom, auditEventData } from "@/lib/api/audit";
import { parseWireDate } from "@/lib/api/wire";
import { CatalogStateError, ValidationError } from "@/lib/catalog/errors";
import { MONEY_PATTERN, parseCurrencyCode } from "@/lib/catalog/display";
import type { Principal } from "@/lib/catalog/service";

// The sale-recording use-case (Phase 4, PR 4.3 — extracted from the
// action). The record and the Sold transition commit together or not at
// all; the archive-mending path (item already Sold/Shipped) writes the
// record alone, the state does not move again. The DB's `itemId @unique`
// is the idempotency mechanism (03 §8): a second PUT is a 409 conflict,
// never a duplicate. Both actor kinds audit, as the action always did.

export type AuditContext = { requestId?: string | null; ip?: string | null };

// The family records from Indonesia (UTC+7): a "today" sale posted before
// 07:00 WIB is still yesterday in UTC, so a sale date may sit up to 14 hours
// in the future without being a typo.
const FUTURE_DATE_SLACK_MS = 14 * 60 * 60 * 1000;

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



export type SaleRecorded = {
  id: string;
  itemId: string;
  marketplaceId: string;
  price: number;
  currency: string;
  soldOn: Date;
  createdAt: Date;
  movedToSold: boolean;
};

export async function recordItemSale(
  principal: Principal,
  itemId: string,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<SaleRecorded | null> {
  assertMoneyWrite(principal);
  const requestId = ctx?.requestId ?? null;

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) return null;

  // The normal path records the sale of a Reserved piece and marks it Sold.
  // Items marked Sold or Shipped before sale recording existed can still
  // get their record attached — the archive must not have a hole in it —
  // but their state does not move again.
  const existing = await prisma.sale.findUnique({ where: { itemId } });
  if (existing) {
    throw new CatalogStateError("The sale is already recorded on this item.");
  }
  if (item.state !== "RESERVED" && item.state !== "SOLD" && item.state !== "SHIPPED") {
    throw new CatalogStateError(
      `Only a Reserved item can be marked Sold — this one is ${item.state.toLowerCase()}.`
    );
  }

  // Field rules are the cockpit's, exactly (03 §6 — reuse, don't duplicate).
  const fieldErrors: Record<string, string> = {};
  const priceRaw = typeof input.amount === "string" ? input.amount.trim() : "";
  const marketplaceId = typeof input.marketplaceId === "string" ? input.marketplaceId : "";
  const soldOn = parseWireDate(input.soldOn);
  const currency = typeof input.currency === "string" ? parseCurrencyCode(input.currency.trim()) : null;

  if (!MONEY_PATTERN.test(priceRaw) || Number(priceRaw) === 0) {
    fieldErrors.amount = "Enter the sale price as a positive number, up to 2 decimals.";
  }
  if (!currency) {
    fieldErrors.currency = "Enter the 3-letter currency code the buyer paid in.";
  }
  if (!soldOn) {
    fieldErrors.soldOn = "Enter the date the item sold (YYYY-MM-DD or an ISO instant).";
  } else if (soldOn.getTime() > Date.now() + FUTURE_DATE_SLACK_MS) {
    fieldErrors.soldOn = "The sale date cannot be in the future.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; "),
      fieldErrors
    );
  }

  const marketplace = await prisma.marketplace.findUnique({ where: { id: marketplaceId } });
  if (!marketplace) {
    throw new ValidationError("Choose the marketplace the item sold on.");
  }

  const movedToSold = item.state === "RESERVED";
  let sale: Sale;
  try {
    sale = await prisma.$transaction(async (tx) => {
      const created = await tx.sale.create({
        data: {
          itemId,
          marketplaceId,
          price: priceRaw,
          currency: currency!,
          soldOn: soldOn!,
        },
      });
      if (movedToSold) {
        await tx.item.update({
          where: { id: itemId },
          data: { state: "SOLD" },
        });
        await tx.lifecycleEvent.create({
          data: { itemId, state: "SOLD" },
        });
      }
      await tx.auditEvent.create({
        data: auditEventData(actorFrom(principal), {
          action: "sale.record",
          resource: `Item:${itemId}`,
          after: {
            price: priceRaw,
            currency,
            marketplaceId,
            soldOn: soldOn!.toISOString(),
          },
          requestId,
          ip: ctx?.ip ?? null,
        }),
      });
      return created;
    });
  } catch (error) {
    // The race loser lands here: the pre-check passed, but the constraint
    // is the arbiter. Same friendly message as the pre-check.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new CatalogStateError("The sale is already recorded on this item.");
    }
    throw error;
  }

  revalidateItemPages(itemId);
  return {
    id: sale.id,
    itemId,
    marketplaceId,
    price: Number(sale.price),
    currency: sale.currency,
    soldOn: sale.soldOn,
    createdAt: sale.createdAt,
    movedToSold,
  };
}
