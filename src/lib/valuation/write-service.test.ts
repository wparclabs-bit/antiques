import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import { ValidationError } from "@/lib/catalog/errors"; void ValidationError;
import {
  addComparableEvidence,
  removeComparableEvidence,
  setValuationRange,
} from "@/lib/valuation/write-service";
import type { Principal } from "@/lib/catalog/service";

// Phase 4 (PR 4.3): the pricing-evidence and valuation use-cases. Money
// writes pair catalog:write with finance:read (04's scope matrix); the
// valuation's attribution is a USER for the cockpit and a labeled token
// for the API (setById stays a User FK — token rows carry setByLabel).

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;
const USER: Principal = { kind: "user", user: OWNER };
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "field-script", scopes: ["catalog:write", "finance:read"] },
};

const COMPARABLE_INPUT = {
  source: "eBay sold listing",
  soldOn: "2026-10-01",
  amount: "240.00",
  currency: "USD",
};

async function seedItem() {
  return prisma.item.create({
    data: {
      name: "Meja Konsul",
      category: "FURNITURE",
      state: "CATALOGED",
      fiftyYearsOld: true,
      attributes: { material: "Mahoni", heightCm: 80, widthCm: 120, depthCm: 60 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
    },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "Comparable", "Valuation", "AuditEvent", "LifecycleEvent", "User" CASCADE`
  );
  // The valuation's USER attribution is a real FK — the cockpit's Owner
  // must exist for the row to land.
  await prisma.user.create({ data: { id: OWNER.id, email: OWNER.email, name: OWNER.name, passwordHash: "x" } });
});

test("money writes refuse a token without the catalog:write + finance:read pairing", async () => {
  const item = await seedItem();
  const writeOnly: Principal = { kind: "token", row: { id: "t", name: "w", scopes: ["catalog:write"] } };
  await expect(addComparableEvidence(writeOnly, item.id, COMPARABLE_INPUT)).rejects.toThrow(ForbiddenError);
  await expect(setValuationRange(writeOnly, item.id, { minAmount: "1", maxAmount: "2", currency: "USD" })).rejects.toThrow(ForbiddenError);
});

test("a comparable records with its evidence; the wire carries the flat price", async () => {
  const item = await seedItem();
  const comparable = await addComparableEvidence(WRITER, item.id, COMPARABLE_INPUT, { requestId: "req_c1" });
  expect(comparable?.price).toBe(240);
  expect(comparable?.currency).toBe("USD");
  expect(comparable?.source).toBe("eBay sold listing");

  const audit = await prisma.auditEvent.findFirst({ where: { action: "comparable.add" } });
  expect(audit?.actorType).toBe("TOKEN");
});

test("the comparable field rules are the cockpit's, exactly", async () => {
  const item = await seedItem();
  await expect(addComparableEvidence(WRITER, item.id, { ...COMPARABLE_INPUT, source: "" })).rejects.toThrow(
    /Enter where the sale happened/
  );
  await expect(addComparableEvidence(WRITER, item.id, { ...COMPARABLE_INPUT, url: "ftp://x" })).rejects.toThrow(
    /must start with http/
  );
  await expect(addComparableEvidence(WRITER, item.id, { ...COMPARABLE_INPUT, soldOn: "2030-01-01" })).rejects.toThrow(
    /cannot be in the future/
  );
  await expect(addComparableEvidence(WRITER, item.id, { ...COMPARABLE_INPUT, amount: "abc" })).rejects.toThrow(
    /sold price as a number/
  );
  await expect(addComparableEvidence(WRITER, item.id, { ...COMPARABLE_INPUT, currency: "US" })).rejects.toThrow(
    /3-letter currency code/
  );
  expect(await addComparableEvidence(WRITER, "no-such-id", COMPARABLE_INPUT)).toBeNull();
});

test("removeComparableEvidence deletes the row and reports its item for revalidation", async () => {
  const item = await seedItem();
  const comparable = await addComparableEvidence(WRITER, item.id, COMPARABLE_INPUT);
  const removed = await removeComparableEvidence(WRITER, comparable!.id);
  expect(removed?.itemId).toBe(item.id);
  expect(await prisma.comparable.count({ where: { itemId: item.id } })).toBe(0);
  expect(await removeComparableEvidence(WRITER, "no-such-id")).toBeNull();
});

test("setValuationRange appends history; the cockpit's rows attribute a USER, the API's a labeled token", async () => {
  const item = await seedItem();

  await expect(
    setValuationRange(WRITER, item.id, { minAmount: "500.00", maxAmount: "100.00", currency: "USD" })
  ).rejects.toThrow(/maximum must be at least the minimum/);

  const viaToken = await setValuationRange(WRITER, item.id, { minAmount: "200.00", maxAmount: "300.00", currency: "USD" });
  expect(viaToken?.minPrice).toBe(200);
  expect(viaToken?.setByName).toBe("field-script");
  const tokenRow = await prisma.valuation.findFirst({ where: { setByLabel: "field-script" } });
  expect(tokenRow?.setById).toBeNull();

  await setValuationRange(USER, item.id, { minAmount: "21000000", maxAmount: "25000000", currency: "IDR" });
  const userRow = await prisma.valuation.findFirst({ where: { setById: OWNER.id } });
  expect(userRow?.currency).toBe("IDR");
  expect(userRow?.setByLabel).toBeNull();

  const history = await prisma.valuation.findMany({ where: { itemId: item.id }, orderBy: { createdAt: "asc" } });
  expect(history).toHaveLength(2);
});

test("an unknown item is null on every path", async () => {
  expect(await setValuationRange(WRITER, "no-such-id", { minAmount: "1", maxAmount: "2", currency: "USD" })).toBeNull();
});
