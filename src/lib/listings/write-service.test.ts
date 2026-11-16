import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import { CatalogStateError, ValidationError } from "@/lib/catalog/errors";
import { recordListingOffer, updateListingOffer } from "@/lib/listings/write-service";
import type { Principal } from "@/lib/catalog/service";
import type { ItemState } from "@/generated/prisma/enums";

// Phase 4 (PR 4.3): the listing use-cases. The marketplace's currency rule
// (IDR domestic, the FX setting's currency international) and the activation
// gates (cataloged piece, not reserved-or-beyond, SKBCB on international)
// are inherited from the cockpit. Price-edit-on-PLANNED is the one new rule
// the API wire adds (03 §4 row 20).

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;
const USER: Principal = { kind: "user", user: OWNER };
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "writer", scopes: ["catalog:write"] },
};

const LISTING_INPUT = { marketplaceId: "", amount: "25.00", currency: "USD" };

async function seedItem(state: string = "CATALOGED", fiftyYearsOld = true, certified = false) {
  return prisma.item.create({
    data: {
      name: "Meja Konsul",
      category: "FURNITURE",
      state: state as ItemState,
      fiftyYearsOld,
      attributes: { material: "Mahoni", heightCm: 80, widthCm: 120, depthCm: 60 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
      ...(certified
        ? { skbcbCertificateNumber: "SKB-1", skbcbScanPublicId: "antiques/certificates/s1", skbcbScanFormat: "jpg" }
        : {}),
    },
  });
}

let marketplaceCounter = 0;

async function seedMarketplace(region: "DOMESTIC" | "INTERNATIONAL") {
  return prisma.marketplace.create({
    data: { name: region === "DOMESTIC" ? `Tokopedia-${++marketplaceCounter}` : `eBay-${++marketplaceCounter}`, region, feePercent: 10 },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "Listing", "Marketplace", "AuditEvent", "LifecycleEvent", "User", "PricingSetting" CASCADE`
  );
});

test("recordListingOffer forces the marketplace's currency — IDR domestic, FX international", async () => {
  const item = await seedItem();
  const domestic = await seedMarketplace("DOMESTIC");
  await expect(
    recordListingOffer(WRITER, item.id, { ...LISTING_INPUT, marketplaceId: domestic.id, currency: "USD" })
  ).rejects.toThrow(/listings price in IDR/);

  const offer = await recordListingOffer(WRITER, item.id, {
    ...LISTING_INPUT,
    marketplaceId: domestic.id,
    currency: "IDR",
    amount: "1500000",
  });
  expect(offer?.status).toBe("PLANNED");
  expect(offer?.price).toBe(1500000);
  expect(offer?.currency).toBe("IDR");
});

test("an international listing prices in the FX setting's currency", async () => {
  const item = await seedItem();
  const international = await seedMarketplace("INTERNATIONAL");
  await expect(
    recordListingOffer(WRITER, item.id, { ...LISTING_INPUT, marketplaceId: international.id, currency: "IDR" })
  ).rejects.toThrow(/marketplace currency in your FX settings/);
  // No FX row seeded yet → the seed's default currency is what the rule
  // demands; a wrong-currency attempt still refuses with the same string.
  await expect(
    recordListingOffer(WRITER, item.id, { ...LISTING_INPUT, marketplaceId: international.id, currency: "GBP" })
  ).rejects.toThrow(ValidationError);
});

test("an unknown marketplace or item refuses with the cockpit's strings", async () => {
  const item = await seedItem();
  await expect(
    recordListingOffer(WRITER, item.id, { ...LISTING_INPUT, marketplaceId: "no-such" })
  ).rejects.toThrow(/Choose a marketplace from the list/);
  expect(await recordListingOffer(WRITER, "no-such-id", LISTING_INPUT)).toBeNull();
});

test("activation gates: draft refuses, reserved refuses, international needs the certificate", async () => {
  const draft = await seedItem("DRAFT");
  const draftListing = await recordListingOffer(WRITER, draft.id, {
    marketplaceId: (await seedMarketplace("DOMESTIC")).id,
    amount: "1",
    currency: "IDR",
  });
  await expect(
    updateListingOffer(WRITER, draftListing!.id, { to: "ACTIVE" })
  ).rejects.toThrow(/Finish cataloging this item/);

  const reserved = await seedItem("RESERVED");
  const reservedListing = await recordListingOffer(WRITER, reserved.id, {
    marketplaceId: (await seedMarketplace("DOMESTIC")).id,
    amount: "1",
    currency: "IDR",
  });
  await expect(
    updateListingOffer(WRITER, reservedListing!.id, { to: "ACTIVE" })
  ).rejects.toThrow(/already reserved — record a listing only before it is reserved/);

  const uncertified = await seedItem("CATALOGED", true, false);
  const intlListing = await recordListingOffer(WRITER, uncertified.id, {
    marketplaceId: (await seedMarketplace("INTERNATIONAL")).id,
    amount: "25.00",
    currency: "USD",
  });
  await expect(
    updateListingOffer(WRITER, intlListing!.id, { to: "ACTIVE" })
  ).rejects.toThrow(/cannot be offered internationally/);
});

test("activation succeeds for a certified piece on a domestic channel", async () => {
  const item = await seedItem("CATALOGED", true, true);
  const listing = await recordListingOffer(WRITER, item.id, {
    marketplaceId: (await seedMarketplace("DOMESTIC")).id,
    amount: "1500000",
    currency: "IDR",
  });
  const active = await updateListingOffer(WRITER, listing!.id, { to: "ACTIVE" });
  expect(active?.status).toBe("ACTIVE");

  await expect(updateListingOffer(WRITER, listing!.id, { to: "ACTIVE" })).rejects.toThrow(
    /Only a planned listing can go active/
  );
  const ended = await updateListingOffer(WRITER, listing!.id, { to: "ENDED" });
  expect(ended?.status).toBe("ENDED");
  await expect(updateListingOffer(WRITER, listing!.id, { to: "ENDED" })).rejects.toThrow(
    /already ended/
  );
});

test("the price of a PLANNED listing can change; a live one cannot (the API's new rule)", async () => {
  const item = await seedItem("CATALOGED", true, true);
  const listing = await recordListingOffer(WRITER, item.id, {
    marketplaceId: (await seedMarketplace("DOMESTIC")).id,
    amount: "1500000",
    currency: "IDR",
  });

  const edited = await updateListingOffer(WRITER, listing!.id, { amount: "1750000", currency: "IDR" });
  expect(edited?.price).toBe(1750000);

  await updateListingOffer(WRITER, listing!.id, { to: "ACTIVE" });
  await expect(
    updateListingOffer(WRITER, listing!.id, { amount: "2000000", currency: "IDR" })
  ).rejects.toThrow(CatalogStateError);
});

test("a token without catalog:write is refused; the cockpit's user path writes no audit row", async () => {
  const item = await seedItem();
  const reader: Principal = { kind: "token", row: { id: "t", name: "r", scopes: ["catalog:read"] } };
  await expect(recordListingOffer(reader, item.id, LISTING_INPUT)).rejects.toThrow(ForbiddenError);

  await recordListingOffer(USER, item.id, {
    marketplaceId: (await seedMarketplace("DOMESTIC")).id,
    amount: "1500000",
    currency: "IDR",
  });
  expect(await prisma.auditEvent.count()).toBe(0);

  await recordListingOffer(WRITER, item.id, {
    marketplaceId: (await seedMarketplace("INTERNATIONAL")).id,
    amount: "25.00",
    currency: "USD",
  });
  expect(await prisma.auditEvent.count()).toBe(1);
});
