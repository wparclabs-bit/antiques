import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import { ValidationError } from "@/lib/catalog/errors";
import { transitionItemState } from "@/lib/lifecycle/write-service";
import { markItemCataloged } from "@/lib/catalog/write-service";
import type { Principal } from "@/lib/catalog/service";
import type { ItemState } from "@/generated/prisma/enums";

// Phase 4 (PR 4.3): the lifecycle transition use-case under both adapters.
// The state machine, the LISTED prerequisites (an ACTIVE listing) and the
// SKBCB export gate are inherited from the cockpit's rules — never
// re-implemented. Both actor kinds audit exactly as the action always did
// (USER rows preserved byte-for-byte; TOKEN rows are the API's new trail).

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;
const USER: Principal = { kind: "user", user: OWNER };
const READER: Principal = {
  kind: "token",
  row: { id: "tok-read", name: "reader", scopes: ["catalog:read"] },
};
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "writer", scopes: ["catalog:write"] },
};

const FURNITURE_ATTRIBUTES = { material: "Teak", heightCm: 100, widthCm: 50, depthCm: 40 };

async function seedItem(state: string, options?: { certified?: boolean }) {
  return prisma.item.create({
    data: {
      name: "Meja Konsul",
      category: "FURNITURE",
      state: state as ItemState,
      fiftyYearsOld: true,
      attributes: FURNITURE_ATTRIBUTES,
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
      ...(options?.certified
        ? { skbcbCertificateNumber: "SKB-1", skbcbScanPublicId: "antiques/certificates/s1", skbcbScanFormat: "jpg" }
        : {}),
    },
  });
}

let marketplaceCounter = 0;

async function seedActiveListing(itemId: string, region: "DOMESTIC" | "INTERNATIONAL") {
  const marketplace = await prisma.marketplace.create({
    data: { name: region === "DOMESTIC" ? `Tokopedia-${++marketplaceCounter}` : `eBay-${++marketplaceCounter}`, region, feePercent: 10 },
  });
  return prisma.listing.create({
    data: { itemId, marketplaceId: marketplace.id, price: "1500000", currency: region === "DOMESTIC" ? "IDR" : "USD", status: "ACTIVE" },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "Listing", "Marketplace", "AuditEvent", "LifecycleEvent", "User" CASCADE`
  );
});

test("every transition refuses a token without catalog:write", async () => {
  const item = await seedItem("CATALOGED");
  await expect(transitionItemState(READER, item.id, "LISTED")).rejects.toThrow(ForbiddenError);
});

test("an unknown target names the sale endpoint; SOLD never transitions directly", async () => {
  const item = await seedItem("RESERVED");
  await expect(transitionItemState(WRITER, item.id, "SOLD")).rejects.toThrow(ValidationError);
  await expect(transitionItemState(WRITER, item.id, "FLYING")).rejects.toThrow(/Unknown lifecycle step/);
});

test("an illegal move carries the cockpit's exact message", async () => {
  const item = await seedItem("CATALOGED");
  await expect(transitionItemState(WRITER, item.id, "SHIPPED")).rejects.toThrow(
    /A cataloged item cannot be marked shipped/
  );
});

test("entering LISTED requires an ACTIVE listing — the offer record is the source of truth", async () => {
  const item = await seedItem("CATALOGED", { certified: true });
  await expect(transitionItemState(WRITER, item.id, "LISTED")).rejects.toThrow(
    /Record a listing on this item and mark it active first/
  );
});

test("an uncertified 50+ piece cannot go LISTED on an international offer — the gate binds", async () => {
  const item = await seedItem("CATALOGED");
  await seedActiveListing(item.id, "INTERNATIONAL");
  await expect(transitionItemState(WRITER, item.id, "LISTED")).rejects.toThrow(
    /cannot be offered internationally/
  );
});

test("the happy path commits state + history + audit together, for BOTH actor kinds", async () => {
  const tokenItem = await seedItem("CATALOGED", { certified: true });
  await seedActiveListing(tokenItem.id, "DOMESTIC");
  const viaToken = (await transitionItemState(WRITER, tokenItem.id, "LISTED", { requestId: "req_t1" }))!;
  expect(viaToken.state).toBe("LISTED");

  // The fixture seeds the item straight into CATALOGED (no history row) —
  // the transition's own history entry is the LISTED row.
  const events = await prisma.lifecycleEvent.findMany({ where: { itemId: tokenItem.id }, orderBy: { createdAt: "asc" } });
  expect(events.map((event) => event.state)).toEqual(["LISTED"]);
  const tokenAudit = await prisma.auditEvent.findFirst({ where: { action: "item.transition" } });
  expect(tokenAudit?.actorType).toBe("TOKEN");
  expect(tokenAudit?.actorId).toBe("tok-write");

  // The cockpit path keeps writing USER rows exactly as before.
  const userItem = await seedItem("CATALOGED", { certified: true });
  await seedActiveListing(userItem.id, "DOMESTIC");
  await transitionItemState(USER, userItem.id, "LISTED");
  const userAudit = await prisma.auditEvent.findFirst({ where: { actorType: "USER" } });
  expect(userAudit?.actorId).toBe("u1");
  expect(userAudit?.requestId).toBeNull();
});

test("CATALOGED routes through the completeness gate — a short draft refuses", async () => {
  const item = await prisma.item.create({
    data: {
      name: "Meja Setengah",
      category: "FURNITURE",
      state: "DRAFT",
      fiftyYearsOld: true,
      attributes: {},
    },
  });
  await expect(transitionItemState(WRITER, item.id, "CATALOGED")).rejects.toThrow(
    /Still needed before this can be Cataloged/
  );
});

test("markItemCataloged: a complete draft catalogs with its history row — null for an unknown id", async () => {
  const item = await seedItem("DRAFT");
  const detail = await markItemCataloged(WRITER, item.id, { requestId: "req_c9" });
  expect(detail?.state).toBe("CATALOGED");
  expect(await markItemCataloged(WRITER, "no-such-id")).toBeNull();
  const audit = await prisma.auditEvent.findFirst({ where: { action: "item.catalog" } });
  expect(audit?.actorType).toBe("TOKEN");
  expect(audit?.after).toEqual({ state: "CATALOGED" });
});

test("a missing item is null on every path", async () => {
  expect(await transitionItemState(WRITER, "no-such-id", "LISTED")).toBeNull();
});
