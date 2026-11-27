import { vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { beforeEach, expect, test } from "vitest";

import { prisma } from "@/lib/db";
import {
  listItems,
  getItem,
  listItemPhotos,
  type Principal,
} from "./service";

// Phase 3 PR 3.2: the service layer under both adapters. The USER principal
// is what the cockpit actions delegate with; the TOKEN principal is what the
// v1 routes delegate with — scopes and finance stripping apply to tokens
// only, and the cockpit behavior is byte-identical to before.

  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "User", "Session", "ApiToken", "Item", "Photo", "Sale", "Marketplace", "LifecycleEvent" CASCADE`
  );
});

async function seedItem(overrides: {
  costBasisIdr?: number | null;
  state?: "DRAFT" | "CATALOGED" | "LISTED";
  name?: string;
}) {
  return prisma.item.create({
    data: {
      name: overrides.name ?? "Jati Teak Cabinet",
      category: "FURNITURE",
      state: overrides.state ?? "CATALOGED",
      costBasisIdr: overrides.costBasisIdr ?? 4_500_000,
      attributes: { material: "Teak" },
    },
  });
}

const user: Principal = {
  kind: "user",
  user: { id: "u1", email: "u@test.local", name: "U" },
};

function token(scopes: string[]): Principal {
  return { kind: "token", row: { id: "t1", name: "t", scopes } };
}

test("a token with catalog:read lists items with full finance fields when finance:read is held", async () => {
  const item = await seedItem({});
  const result = await listItems(token(["catalog:read", "finance:read"]), {});
  expect(result.data).toHaveLength(1);
  expect(result.data[0].id).toBe(item.id);
  expect(result.data[0].costBasisIdr).toBe(4_500_000);
  expect((result.data[0] as { _omitted?: string[] })._omitted).toBeUndefined();
});

test("a token without finance:read gets cost basis and sale stripped, with the _omitted marker", async () => {
  const item = await seedItem({ costBasisIdr: 4_500_000 });
  const marketplace = await prisma.marketplace.create({
    data: { name: "Tokopedia", region: "DOMESTIC", feePercent: 5 },
  });
  await prisma.sale.create({
    data: {
      itemId: item.id,
      marketplaceId: marketplace.id,
      price: "1500000",
      currency: "IDR",
      soldOn: new Date("2026-11-01"),
    },
  });

  const result = await listItems(token(["catalog:read"]), {});
  expect(result.data).toHaveLength(1);
  const row = result.data[0] as Record<string, unknown>;
  expect(row.costBasisIdr).toBeUndefined();
  expect(row.sale).toBeUndefined();
  expect(row._omitted).toEqual(["finance"]);
  // Non-finance fields survive.
  expect(row.name).toBe("Jati Teak Cabinet");
  expect(row.state).toBe("CATALOGED");
});

test("a USER principal (the cockpit) keeps finance fields — no stripping", async () => {
  await seedItem({});
  const result = await listItems(user, {});
  const row = result.data[0] as Record<string, unknown>;
  expect(row.costBasisIdr).toBe(4_500_000);
  expect(row._omitted).toBeUndefined();
});

test("a token without catalog:read is refused on every read", async () => {
  await seedItem({});
  const noScopes = token(["finance:read"]);
  await expect(listItems(noScopes, {})).rejects.toThrow(/catalog:read/);
  const item = await prisma.item.findFirst();
  await expect(getItem(noScopes, item!.id)).rejects.toThrow(/catalog:read/);
  await expect(listItemPhotos(noScopes, item!.id)).rejects.toThrow(/catalog:read/);
});

test("getItem strips finance for tokens without finance:read and keeps skbcb", async () => {
  const item = await seedItem({});
  const detail = await getItem(token(["catalog:read"]), item.id);
  expect(detail).not.toBeNull();
  const raw = detail as unknown as Record<string, unknown>;
  expect(raw.costBasisIdr).toBeUndefined();
  expect(raw._omitted).toEqual(["finance"]);
  expect(raw.skbcb).toBeTruthy(); // compliance data is not finance
  expect((detail!.attributes as Record<string, unknown>).material).toBe("Teak");
});

// Phase 5 step 1 (.scratch/phase-5/issues/01): the SKBCB scan is signed
// delivery — a bare CDN URL would expose a compliance document to anyone
// holding the publicId once the folder flips to restricted access.
test("getItem's certificate scan URL is signed delivery, never bare", async () => {
  const item = await seedItem({});
  await prisma.item.update({
    where: { id: item.id },
    data: {
      skbcbCertificateNumber: "SK-2026-001",
      skbcbScanPublicId: "antiques/certificates/scan-1",
      skbcbScanFormat: "jpg",
    },
  });
  const detail = await getItem(user, item.id);
  expect(detail?.skbcb.hasScan).toBe(true);
  expect(detail?.skbcb.scanUrl).toMatch(
    /\/image\/upload\/f_auto,q_auto,c_limit,w_1200,h_1200\/s--[A-Za-z0-9_-]{8}--\/antiques\/certificates\/scan-1\.jpg$/
  );
  // Items without a scan keep a null URL (graceful "not yet").
  const bare = await seedItem({ name: "No Scan Piece" });
  const bareDetail = await getItem(user, bare.id);
  expect(bareDetail?.skbcb.scanUrl).toBeNull();
});

test("getItem with finance:read keeps cost basis", async () => {
  const item = await seedItem({});
  const detail = await getItem(token(["catalog:read", "finance:read"]), item.id);
  expect(detail?.costBasisIdr).toBe(4_500_000);
});

test("getItem: unknown id is null", async () => {
  expect(await getItem(user, "no-such-id")).toBeNull();
});

test("cursor pagination walks the whole catalog in stable order", async () => {
  for (let i = 0; i < 5; i++) {
    await seedItem({ name: `Piece ${i}` });
  }
  const principal = token(["catalog:read", "finance:read"]);

  const page1 = await listItems(principal, { limit: 2 });
  expect(page1.data).toHaveLength(2);
  expect(page1.meta.hasMore).toBe(true);
  expect(page1.meta.nextCursor).toBeTruthy();

  const page2 = await listItems(principal, {
    limit: 2,
    cursor: page1.meta.nextCursor!,
  });
  expect(page2.data).toHaveLength(2);

  const page3 = await listItems(principal, {
    limit: 2,
    cursor: page2.meta.nextCursor!,
  });
  expect(page3.data).toHaveLength(1);
  expect(page3.meta.hasMore).toBe(false);

  // No repeats across pages.
  const ids = [...page1.data, ...page2.data, ...page3.data].map((r) => r.id);
  expect(new Set(ids).size).toBe(5);
});

test("the limit is clamped to 100", async () => {
  const result = await listItems(user, { limit: 5000 });
  expect(result.meta.limit).toBe(100);
});

test("listItemPhotos returns photos in position order", async () => {
  const item = await seedItem({});
  await prisma.photo.createMany({
    data: [
      { itemId: item.id, publicId: "antiques/items/p2", format: "jpg", width: 10, height: 10, position: 2 },
      { itemId: item.id, publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 },
    ],
  });

  const photos = (await listItemPhotos(token(["catalog:read"]), item.id))!;
  expect(photos.map((p) => p.position)).toEqual([1, 2]);
  expect(photos[0].url).toContain("antiques/items/p1");
});
