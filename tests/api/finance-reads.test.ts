import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { GET as comparablesGET } from "@/app/api/v1/items/[id]/comparables/route";
import { GET as valuationsGET } from "@/app/api/v1/items/[id]/valuations/route";
import { GET as listingsGET } from "@/app/api/v1/items/[id]/listings/route";
import { GET as salesGET } from "@/app/api/v1/sales/route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

// Phase 3 PR 3.4 — the finance read surface. Scope matrix, contract
// key-sets against the amended 04 (flat money shapes), and the sold
// ledger's ETag/304. Money fields are the CONFIDENTIAL class (file 08 §3):
// finance:read is the only key that opens them.

let reader = "";
let finance = "";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo", "Sale", "Marketplace", "Comparable", "Valuation", "User" CASCADE`
  );
  const r = generateApiToken();
  await prisma.apiToken.create({
    data: { name: "reader", prefix: r.prefix, tokenHash: r.hash, scopes: ["catalog:read"] },
  });
  reader = r.token;
  const f = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "finance",
      prefix: f.prefix,
      tokenHash: f.hash,
      scopes: ["catalog:read", "finance:read"],
    },
  });
  finance = f.token;
});

async function seedSoldItem() {
  const item = await prisma.item.create({
    data: {
      name: "Sold Cabinet",
      category: "FURNITURE",
      state: "SOLD",
      costBasisIdr: 4_500_000,
      attributes: {},
    },
  });
  const marketplace = await prisma.marketplace.create({
    data: { name: "eBay", region: "INTERNATIONAL", feePercent: 10 },
  });
  const sale = await prisma.sale.create({
    data: {
      itemId: item.id,
      marketplaceId: marketplace.id,
      price: "1250.00",
      currency: "USD",
      soldOn: new Date("2026-11-01"),
    },
  });
  await prisma.comparable.create({
    data: {
      itemId: item.id,
      source: "eBay",
      url: "https://www.ebay.com/itm/1",
      soldOn: new Date("2026-10-01"),
      price: "1300.00",
      currency: "USD",
      notes: "Same model.",
    },
  });
  await prisma.valuation.create({
    data: {
      itemId: item.id,
      minPrice: "1000.00",
      maxPrice: "1500.00",
      currency: "USD",
      setById: owner(),
    },
  });
  await prisma.listing.create({
    data: {
      itemId: item.id,
      marketplaceId: marketplace.id,
      price: "1400.00",
      currency: "USD",
      status: "ENDED",
    },
  });
  return { item, marketplace, sale };
}

let ownerId: string | null = null;
function owner(): string {
  if (!ownerId) throw new Error("owner not seeded");
  return ownerId;
}
// A real owner row for the valuation's setById FK.
beforeEach(async () => {
  const user = await prisma.user.upsert({
    where: { email: "finance@test.local" },
    update: {},
    create: {
      email: "finance@test.local",
      name: "Finance Owner",
      passwordHash: "not-a-real-hash",
    },
  });
  ownerId = user.id;
});

test("anonymous callers are 401 on all four finance-surface routes", async () => {
  const { item } = await seedSoldItem();
  const noAuth = { headers: new Headers() };
  expect(
    (await comparablesGET(new Request(`https://x/api/v1/items/${item.id}/comparables`, noAuth), { params: Promise.resolve({ id: item.id }) })).status
  ).toBe(401);
  expect(
    (await valuationsGET(new Request(`https://x/api/v1/items/${item.id}/valuations`, noAuth), { params: Promise.resolve({ id: item.id }) })).status
  ).toBe(401);
  expect(
    (await listingsGET(new Request(`https://x/api/v1/items/${item.id}/listings`, noAuth), { params: Promise.resolve({ id: item.id }) })).status
  ).toBe(401);
  expect(
    (await salesGET(new Request("https://x/api/v1/sales", noAuth))).status
  ).toBe(401);
});

test("catalog:read alone is 403 FORBIDDEN on the three finance routes", async () => {
  const { item } = await seedSoldItem();
  const readerHeaders = { authorization: `Bearer ${reader}` };

  const comparables = await comparablesGET(
    new Request(`https://x/api/v1/items/${item.id}/comparables`, { headers: readerHeaders }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(comparables.status).toBe(403);
  const body = (await comparables.json()) as { code: string; detail?: string };
  expect(body.code).toBe("FORBIDDEN");
  expect(body.detail).toContain("finance:read");

  expect(
    (await valuationsGET(new Request(`https://x/api/v1/items/${item.id}/valuations`, { headers: readerHeaders }), { params: Promise.resolve({ id: item.id }) })).status
  ).toBe(403);
  expect(
    (await salesGET(new Request("https://x/api/v1/sales", { headers: readerHeaders }))).status
  ).toBe(403);
});

test("finance:read unlocks comparables and valuations with contract key-sets", async () => {
  const { item } = await seedSoldItem();
  const financeHeaders = { authorization: `Bearer ${finance}` };

  const comparables = await comparablesGET(
    new Request(`https://x/api/v1/items/${item.id}/comparables`, { headers: financeHeaders }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(comparables.status).toBe(200);
  const cBody = (await comparables.json()) as { data: Record<string, unknown>[] };
  expect(Object.keys(cBody).sort()).toEqual(["data"]);
  expect(Object.keys(cBody.data[0]).sort()).toEqual([
    "currency",
    "id",
    "itemId",
    "notes",
    "price",
    "soldOn",
    "source",
    "url",
  ]);
  expect(cBody.data[0].price).toBe(1300);

  const valuations = await valuationsGET(
    new Request(`https://x/api/v1/items/${item.id}/valuations`, { headers: financeHeaders }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(valuations.status).toBe(200);
  const vBody = (await valuations.json()) as { data: Record<string, unknown>[] };
  expect(Object.keys(vBody.data[0]).sort()).toEqual([
    "currency",
    "id",
    "itemId",
    "maxPrice",
    "minPrice",
    "setAt",
    "setByName",
  ]);
});

test("listings answers under catalog:read with the flat listing shape", async () => {
  const { item } = await seedSoldItem();
  const response = await listingsGET(
    new Request(`https://x/api/v1/items/${item.id}/listings`, {
      headers: { authorization: `Bearer ${reader}` },
    }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { data: Record<string, unknown>[] };
  expect(Object.keys(body.data[0]).sort()).toEqual([
    "createdAt",
    "currency",
    "id",
    "itemId",
    "marketplaceId",
    "marketplaceName",
    "price",
    "status",
    "updatedAt",
  ]);
  expect(body.data[0].status).toBe("ENDED");
});

test("the sold ledger paginates and honours the marketplace filter", async () => {
  await seedSoldItem();
  const financeHeaders = { authorization: `Bearer ${finance}` };

  const page = await salesGET(
    new Request("https://x/api/v1/sales?limit=1", { headers: financeHeaders })
  );
  expect(page.status).toBe(200);
  const body = (await page.json()) as {
    data: Record<string, unknown>[];
    meta: { hasMore: boolean; limit: number; nextCursor: string | null };
  };
  expect(Object.keys(body).sort()).toEqual(["data", "meta"]);
  expect(Object.keys(body.meta).sort()).toEqual(["hasMore", "limit", "nextCursor"]);
  expect(body.data).toHaveLength(1);
  expect(Object.keys(body.data[0]).sort()).toEqual([
    "currency",
    "id",
    "itemId",
    "marketplaceId",
    "price",
    "soldOn",
  ]);
  expect(body.data[0].price).toBe(1250);

  // The marketplace filter: an unknown marketplace yields an empty ledger.
  const filtered = await salesGET(
    new Request("https://x/api/v1/sales?marketplaceId=no-such", { headers: financeHeaders })
  );
  const filteredBody = (await filtered.json()) as { data: unknown[] };
  expect(filteredBody.data).toHaveLength(0);
  
});

test("the sold ledger answers 304 on If-None-Match (page-derived ETag)", async () => {
  await seedSoldItem();
  const financeHeaders = { authorization: `Bearer ${finance}` };

  const first = await salesGET(
    new Request("https://x/api/v1/sales", { headers: financeHeaders })
  );
  const etag = first.headers.get("etag")!;
  expect(etag).toMatch(/^W\/"/);

  const cached = await salesGET(
    new Request("https://x/api/v1/sales", {
      headers: { ...financeHeaders, "if-none-match": etag },
    })
  );
  expect(cached.status).toBe(304);
  expect(cached.headers.get("etag")).toBe(etag);
  expect(await cached.text()).toBe("");
});
