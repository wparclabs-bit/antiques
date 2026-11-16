import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import { CatalogStateError, ValidationError } from "@/lib/catalog/errors";
import { recordItemSale } from "@/lib/sales/write-service";
import type { Principal } from "@/lib/catalog/service";
import type { ItemState } from "@/generated/prisma/enums";

// Phase 4 (PR 4.3): the sale-recording use-case. The record and the Sold
// transition commit together or not at all; the DB's itemId @unique is the
// idempotency mechanism (03 §8 — a second PUT is a conflict, not a replay).
// The dealer-trip script's headline move lives here.

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;
const USER: Principal = { kind: "user", user: OWNER };
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "writer", scopes: ["catalog:write", "finance:read"] },
};

const SALE_INPUT = {
  amount: "1250000",
  currency: "IDR",
  marketplaceId: "set-per-test",
  soldOn: "2026-11-16",
};

let marketplaceCounter = 0;

async function seedReservedItem(state: string = "RESERVED") {
  const marketplace = await prisma.marketplace.create({
    data: { name: `Tokopedia-${++marketplaceCounter}`, region: "DOMESTIC", feePercent: 8 },
  });
  const item = await prisma.item.create({
    data: {
      name: "Meja Konsul",
      category: "FURNITURE",
      state: state as ItemState,
      fiftyYearsOld: true,
      attributes: { material: "Mahoni", heightCm: 80, widthCm: 120, depthCm: 60 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
    },
  });
  return { item, marketplace };
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "Sale", "Marketplace", "AuditEvent", "LifecycleEvent", "User" CASCADE`
  );
});

test("a token without the finance pairing is refused — money needs BOTH scopes", async () => {
  const { item } = await seedReservedItem();
  const writeOnly: Principal = { kind: "token", row: { id: "t", name: "w", scopes: ["catalog:write"] } };
  await expect(recordItemSale(writeOnly, item.id, SALE_INPUT)).rejects.toThrow(ForbiddenError);
});

test("recording a sale marks the Reserved piece Sold — record, state, history, audit in one commit", async () => {
  const { item, marketplace } = await seedReservedItem();

  const sale = await recordItemSale(WRITER, item.id, { ...SALE_INPUT, marketplaceId: marketplace.id }, { requestId: "req_s1" });
  expect(sale?.price).toBe(1250000);
  expect(sale?.currency).toBe("IDR");
  expect(sale?.marketplaceId).toBe(marketplace.id);

  const fresh = await prisma.item.findUnique({ where: { id: item.id } });
  expect(fresh?.state).toBe("SOLD");
  const events = await prisma.lifecycleEvent.findMany({ where: { itemId: item.id } });
  expect(events.map((event) => event.state)).toContain("SOLD");
  const audit = await prisma.auditEvent.findFirst({ where: { action: "sale.record" } });
  expect(audit?.actorType).toBe("TOKEN");
  expect(audit?.after).toMatchObject({ currency: "IDR" });
});

test("an archive-mend sale records without moving the state again", async () => {
  const { item, marketplace } = await seedReservedItem("SHIPPED");
  const sale = await recordItemSale(USER, item.id, { ...SALE_INPUT, marketplaceId: marketplace.id });
  expect(sale).toBeTruthy();
  const fresh = await prisma.item.findUnique({ where: { id: item.id } });
  expect(fresh?.state).toBe("SHIPPED");
  const events = await prisma.lifecycleEvent.count({ where: { itemId: item.id, state: "SOLD" } });
  expect(events).toBe(0);
  // The cockpit path audits as USER, exactly as the action always did.
  const audit = await prisma.auditEvent.findFirst();
  expect(audit?.actorType).toBe("USER");
});

test("the refusals carry the cockpit's exact strings", async () => {
  const { item } = await seedReservedItem("CATALOGED");
  await expect(recordItemSale(WRITER, item.id, SALE_INPUT)).rejects.toThrow(
    /Only a Reserved item can be marked Sold — this one is cataloged/
  );

  const reserved = await seedReservedItem();
  await expect(
    recordItemSale(WRITER, reserved.item.id, { ...SALE_INPUT, marketplaceId: reserved.marketplace.id, amount: "12.5.0" })
  ).rejects.toThrow(ValidationError);
  await expect(
    recordItemSale(WRITER, reserved.item.id, { ...SALE_INPUT, marketplaceId: reserved.marketplace.id, currency: "DOLLAR" })
  ).rejects.toThrow(/3-letter currency code/);
  await expect(
    recordItemSale(WRITER, reserved.item.id, { ...SALE_INPUT, marketplaceId: reserved.marketplace.id, soldOn: "2026-13-40" })
  ).rejects.toThrow(/Enter the date the item sold/);
  await expect(
    recordItemSale(WRITER, reserved.item.id, { ...SALE_INPUT, marketplaceId: reserved.marketplace.id, soldOn: "2030-01-01" })
  ).rejects.toThrow(/cannot be in the future/);
  await expect(
    recordItemSale(WRITER, reserved.item.id, { ...SALE_INPUT, marketplaceId: "no-such" })
  ).rejects.toThrow(/Choose the marketplace/);
});

test("a second PUT is a conflict — both the pre-check and the unique-constraint race agree", async () => {
  const { item, marketplace } = await seedReservedItem();
  await recordItemSale(WRITER, item.id, { ...SALE_INPUT, marketplaceId: marketplace.id });

  await expect(recordItemSale(WRITER, item.id, { ...SALE_INPUT, marketplaceId: marketplace.id })).rejects.toThrow(
    /The sale is already recorded on this item/
  );

  // The race: the pre-check passes on a second token's request, the
  // constraint is the arbiter. Exactly one sale, and the loser's audit row
  // vanished with the rollback.
  const second: Principal = { kind: "token", row: { id: "tok-2", name: "two", scopes: ["catalog:write", "finance:read"] } };
  const originalTransaction = prisma.$transaction.bind(prisma);
  const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (fn) => {
    return originalTransaction(async (tx: Prisma.TransactionClient) => {
      await tx.sale.create({
        data: { itemId: item.id, marketplaceId: (await prisma.marketplace.findFirst())!.id, price: "1", currency: "IDR", soldOn: new Date() },
      });
      return fn(tx);
    });
  });
  await expect(recordItemSale(second, item.id, SALE_INPUT)).rejects.toThrow(CatalogStateError);
  spy.mockRestore();
  expect(await prisma.sale.count({ where: { itemId: item.id } })).toBe(1);
  expect(await prisma.auditEvent.count()).toBe(1);
});

test("an unknown item is null — the route answers 404", async () => {
  expect(await recordItemSale(WRITER, "no-such-id", SALE_INPUT)).toBeNull();
});
