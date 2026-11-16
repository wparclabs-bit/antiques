import { ForbiddenError } from "@/lib/auth/errors";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { revalidateItemPages } from "@/lib/revalidate";
import { CatalogStateError, GateExportBlockedError, ValidationError } from "@/lib/catalog/errors";
import { MONEY_PATTERN, parseCurrencyCode } from "@/lib/catalog/display";
import { exportGateBlocks, SKBCB_BLOCKED_MESSAGE } from "@/lib/lifecycle/lifecycle";
import { ensureShippingSeed, readPricingDefaults } from "@/lib/shipping/seed";
import type { ListingStatus } from "@/generated/prisma/enums";
import type { Principal } from "@/lib/catalog/service";

// The listing use-cases (Phase 4, PR 4.3 — extracted from the actions).
// The marketplace's currency rule (IDR domestic, the FX setting's currency
// international — the offer record's region decides) and the activation
// gates are inherited from the cockpit. The one NEW rule is the wire's
// (03 §4 row 20): a PLANNED listing's price may change; a live one may
// not. Listings never audited in the cockpit, so tokens audit and users
// do not — the cockpit's behavior stays byte-identical.

export type AuditContext = { requestId?: string | null; ip?: string | null };

function assertCatalogWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("catalog:write")) {
    throw new ForbiddenError("This token lacks the catalog:write scope.");
  }
}

// A database that skipped the seed still gets its marketplaces on first
// write; afterwards the rows are the Owner's to edit.
async function ensureMarketplacesSeeded() {
  if ((await prisma.marketplace.count()) === 0) {
    await ensureShippingSeed();
  }
}

export type ListingWire = {
  id: string;
  itemId: string;
  marketplaceId: string;
  price: number;
  currency: string;
  status: ListingStatus;
  createdAt: Date;
  updatedAt: Date;
};

function toWire(listing: {
  id: string;
  itemId: string;
  marketplaceId: string;
  price: Prisma.Decimal;
  currency: string;
  status: ListingStatus;
  createdAt: Date;
  updatedAt: Date;
}): ListingWire {
  // Decimal columns arrive as Prisma Decimals; the wire carries numbers.
  return { ...listing, price: Number(listing.price) };
}

export async function recordListingOffer(
  principal: Principal,
  itemId: string,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<ListingWire | null> {
  assertCatalogWrite(principal);

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) return null;

  await ensureMarketplacesSeeded();
  const marketplaceId = typeof input.marketplaceId === "string" ? input.marketplaceId : "";
  const marketplace = await prisma.marketplace.findUnique({
    where: { id: marketplaceId },
  });
  if (!marketplace) {
    throw new ValidationError("Choose a marketplace from the list.");
  }

  const fieldErrors: Record<string, string> = {};
  const priceRaw = typeof input.amount === "string" ? input.amount.trim() : "";
  const currency = typeof input.currency === "string" ? parseCurrencyCode(input.currency.trim()) : null;

  if (!MONEY_PATTERN.test(priceRaw) || Number(priceRaw) === 0) {
    fieldErrors.amount = "Enter the price as a positive number with up to 2 decimals.";
  }
  if (!currency) {
    fieldErrors.currency = "Enter the 3-letter currency code the marketplace pays in.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; "),
      fieldErrors
    );
  }

  const pricing = await readPricingDefaults();
  const requiredCurrency =
    marketplace.region === "DOMESTIC" ? "IDR" : pricing.fx.currency;
  if (currency !== requiredCurrency) {
    throw new ValidationError(
      `${marketplace.name} listings price in ${requiredCurrency}${
        marketplace.region === "DOMESTIC"
          ? ""
          : " — the marketplace currency in your FX settings"
      }. Adjust the currency, or change the FX setting first.`
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.listing.create({
      data: {
        itemId,
        marketplaceId,
        price: priceRaw,
        currency,
      },
    });
    if (principal.kind === "token") {
      await tx.auditEvent.create({
        data: {
          actorType: "TOKEN",
          actorId: principal.row.id,
          action: "listing.create",
          resource: `Listing:${row.id}`,
          after: { itemId, marketplaceId, price: priceRaw, currency },
          requestId: ctx?.requestId ?? null,
          ip: ctx?.ip ?? null,
        },
      });
    }
    return row;
  });

  revalidateItemPages(itemId);
  return toWire(created);
}

export async function updateListingOffer(
  principal: Principal,
  listingId: string,
  input: { amount?: unknown; currency?: unknown; to?: unknown },
  ctx?: AuditContext
): Promise<ListingWire | null> {
  assertCatalogWrite(principal);

  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    include: { item: true, marketplace: true },
  });
  if (!listing) return null;

  const wantsPriceChange = input.amount !== undefined || input.currency !== undefined;
  const wantsMove = input.to !== undefined;

  if (input.to !== undefined) {
    const to = input.to;
    if (to !== "ACTIVE" && to !== "ENDED") {
      throw new ValidationError("Unknown listing step.");
    }

    if (to === "ACTIVE") {
      if (listing.status !== "PLANNED") {
        throw new CatalogStateError(
          `Only a planned listing can go active — this one is already ${listing.status.toLowerCase()}.`
        );
      }
      // An offer goes public only for a fully cataloged piece, and never
      // for one already committed or sold. (Not canTransition: a LISTED
      // item may still open a new channel, and that self-loop is not in
      // the item lifecycle's transition table.)
      if (listing.item.state === "DRAFT") {
        throw new CatalogStateError("Finish cataloging this item before its listing goes active.");
      }
      if (
        listing.item.state === "RESERVED" ||
        listing.item.state === "SOLD" ||
        listing.item.state === "SHIPPED"
      ) {
        throw new CatalogStateError(
          `This piece is already ${listing.item.state.toLowerCase()} — record a listing only before it is reserved.`
        );
      }
      if (
        listing.marketplace.region === "INTERNATIONAL" &&
        exportGateBlocks(listing.item)
      ) {
        throw new GateExportBlockedError(SKBCB_BLOCKED_MESSAGE);
      }
    } else if (listing.status === "ENDED") {
      throw new CatalogStateError("This listing is already ended.");
    }
  }

  const data: { status?: ListingStatus; price?: string; currency?: string } = {};
  if (wantsMove) {
    data.status = input.to as ListingStatus;
  }

  if (wantsPriceChange) {
    if (listing.status !== "PLANNED") {
      throw new CatalogStateError(
        `Only a planned listing's price can change — this one is already ${listing.status.toLowerCase()}.`
      );
    }
    const priceRaw = typeof input.amount === "string" ? input.amount.trim() : "";
    const currency = typeof input.currency === "string" ? parseCurrencyCode(input.currency.trim()) : null;
    if (!MONEY_PATTERN.test(priceRaw) || Number(priceRaw) === 0) {
      throw new ValidationError("Enter the price as a positive number with up to 2 decimals.");
    }
    if (!currency) {
      throw new ValidationError("Send the price with its 3-letter currency code.");
    }
    const pricing = await readPricingDefaults();
    const requiredCurrency =
      listing.marketplace.region === "DOMESTIC" ? "IDR" : pricing.fx.currency;
    if (currency !== requiredCurrency) {
      throw new ValidationError(
        `${listing.marketplace.name} listings price in ${requiredCurrency}${
          listing.marketplace.region === "DOMESTIC"
            ? ""
            : " — the marketplace currency in your FX settings"
        }. Adjust the currency, or change the FX setting first.`
      );
    }
    data.price = priceRaw;
    data.currency = currency;
  }

  if (Object.keys(data).length === 0) {
    throw new ValidationError("Send a price to change or a status to move to.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.listing.update({ where: { id: listingId }, data });
    if (principal.kind === "token") {
      await tx.auditEvent.create({
        data: {
          actorType: "TOKEN",
          actorId: principal.row.id,
          action: "listing.update",
          resource: `Listing:${listingId}`,
          before: { status: listing.status, price: String(listing.price), currency: listing.currency },
          after: { status: row.status, price: String(row.price), currency: row.currency },
          requestId: ctx?.requestId ?? null,
          ip: ctx?.ip ?? null,
        },
      });
    }
    return row;
  });

  revalidateItemPages(listing.itemId);
  return toWire(updated);
}
