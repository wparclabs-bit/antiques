import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { POST as transitionsPOST } from "@/app/api/v1/items/[id]/transitions/route";
import { PUT as salePUT } from "@/app/api/v1/items/[id]/sale/route";
import { POST as comparablesPOST } from "@/app/api/v1/items/[id]/comparables/route";
import { DELETE as comparableDELETE } from "@/app/api/v1/comparables/[id]/route";
import { POST as valuationsPOST } from "@/app/api/v1/items/[id]/valuations/route";
import { POST as listingsPOST } from "@/app/api/v1/items/[id]/listings/route";
import { PATCH as listingPATCH } from "@/app/api/v1/listings/[id]/route";
import { GET as salesGET } from "@/app/api/v1/sales/route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

// Phase 4 (PR 4.3): the lifecycle + money WRITE routes. The acceptance
// flow is the Owner's dealer-trip script: record the sale, see it on the
// sales ledger, set the valuation range, log the evidence, close the
// listing — with the gates refusing what the cockpit would refuse.

const BASE = "https://x/api/v1";

function jsonRequest(method: string, path: string, body: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(`${BASE}${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

async function problemOf(response: Response) {
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.requestId).toBeTruthy();
  return body;
}

let bothToken = "";
let writerOnlyToken = "";
let writerTokenId = "";

async function mintToken(name: string, scopes: string[]) {
  const minted = generateApiToken();
  const row = await prisma.apiToken.create({
    data: { name, prefix: minted.prefix, tokenHash: minted.hash, scopes },
  });
  return { token: minted.token, id: row.id };
}

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

// A piece sitting RESERVED with one active domestic offer — the dealer-trip
// starting point.
async function seedReservedWithActiveListing() {
  const marketplace = await prisma.marketplace.create({
    data: { name: "Tokopedia", region: "DOMESTIC", feePercent: 8 },
  });
  const item = await prisma.item.create({
    data: {
      name: "Lemari Kayu Jati",
      category: "FURNITURE",
      state: "RESERVED",
      fiftyYearsOld: true,
      attributes: { material: "Teak", heightCm: 180, widthCm: 90, depthCm: 45 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
      listings: {
        create: { marketplaceId: marketplace.id, price: "1750000", currency: "IDR", status: "ACTIVE" },
      },
    },
  });
  const listing = await prisma.listing.findFirst({ where: { itemId: item.id } });
  return { item, marketplace, listing: listing! };
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo", "Sale", "Listing", "Marketplace", "Comparable", "Valuation", "AuditEvent", "LifecycleEvent", "User", "PricingSetting" CASCADE`
  );
  const both = await mintToken("dealer-script", ["catalog:write", "finance:read"]);
  bothToken = both.token;
  const writerOnly = await mintToken("catalog-only", ["catalog:write"]);
  writerOnlyToken = writerOnly.token;
  writerTokenId = both.id;
});

test("money writes refuse a catalog:write-only token — the pairing rule from 04", async () => {
  const { item } = await seedReservedWithActiveListing();
  const sale = await salePUT(
    jsonRequest("PUT", `/api/v1/items/${item.id}/sale`, { amount: "1", currency: "IDR", marketplaceId: "x", soldOn: "2026-11-16" }, bearer(writerOnlyToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(sale.status).toBe(403);
  expect((await problemOf(sale)).code).toBe("FORBIDDEN");

  const valuation = await valuationsPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/valuations`, { minAmount: "1", maxAmount: "2", currency: "IDR" }, bearer(writerOnlyToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(valuation.status).toBe(403);
});

test("THE DEALER-TRIP FLOW: sale → ledger → valuation → comparable → listing close", async () => {
  const { item, marketplace, listing } = await seedReservedWithActiveListing();

  // 1. Record the sale on the RESERVED piece.
  const sale = await salePUT(
    jsonRequest("PUT", `/api/v1/items/${item.id}/sale`, {
      amount: "1900000", currency: "IDR", marketplaceId: marketplace.id, soldOn: "2026-11-16",
    }, bearer(bothToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(sale.status).toBe(201);
  const saleBody = (await sale.json()) as { id: string; price: number; currency: string; movedToSold?: string };
  expect(saleBody.price).toBe(1900000);
  expect(saleBody.currency).toBe("IDR");

  // 2. The sale shows on the read ledger.
  const ledger = await salesGET(
    new Request(`${BASE}/api/v1/sales`, { headers: bearer(bothToken) })
  );
  expect(ledger.status).toBe(200);
  const ledgerBody = (await ledger.json()) as { data: { itemId: string; price: number }[] };
  expect(ledgerBody.data.some((row) => row.itemId === item.id && row.price === 1900000)).toBe(true);

  // 3. The piece is SOLD with its history row.
  const fresh = await prisma.item.findUnique({ where: { id: item.id } });
  expect(fresh?.state).toBe("SOLD");

  // 4. Set the valuation range the trip taught us.
  const valuation = await valuationsPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/valuations`, { minAmount: "20000000", maxAmount: "25000000", currency: "IDR" }, bearer(bothToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(valuation.status).toBe(201);
  const valuationBody = (await valuation.json()) as { minPrice: number; setByName: string };
  expect(valuationBody.minPrice).toBe(20000000);
  expect(valuationBody.setByName).toBe("dealer-script");

  // 5. Log the evidence.
  const comparable = await comparablesPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/comparables`, {
      source: "Bandung dealer", soldOn: "2026-11-10", amount: "22000000", currency: "IDR",
    }, bearer(bothToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(comparable.status).toBe(201);
  const comparableBody = (await comparable.json()) as { id: string; price: number };
  expect(comparableBody.price).toBe(22000000);

  // 6. Close the listing that sold.
  const closed = await listingPATCH(
    jsonRequest("PATCH", `/api/v1/listings/${listing.id}`, { to: "ENDED" }, bearer(bothToken)),
    { params: Promise.resolve({ id: listing.id }) }
  );
  expect(closed.status).toBe(200);
  expect(((await closed.json()) as { status: string }).status).toBe("ENDED");

  // One audit row per write, all TOKEN-attributed.
  const audits = await prisma.auditEvent.findMany({ where: { actorType: "TOKEN" }, orderBy: { createdAt: "asc" } });
  expect(audits.map((row) => row.action)).toEqual([
    "sale.record", "valuation.set", "comparable.add", "listing.update",
  ]);
});

test("a second PUT sale is 409 CONFLICT_STATE — the unique constraint, not a replay", async () => {
  const { item, marketplace } = await seedReservedWithActiveListing();
  const body = { amount: "1900000", currency: "IDR", marketplaceId: marketplace.id, soldOn: "2026-11-16" };
  const first = await salePUT(jsonRequest("PUT", `/api/v1/items/${item.id}/sale`, body, bearer(bothToken)), {
    params: Promise.resolve({ id: item.id }),
  });
  expect(first.status).toBe(201);

  const second = await salePUT(jsonRequest("PUT", `/api/v1/items/${item.id}/sale`, body, bearer(bothToken)), {
    params: Promise.resolve({ id: item.id }),
  });
  expect(second.status).toBe(409);
  expect((await problemOf(second)).code).toBe("CONFLICT_STATE");
  expect(await prisma.sale.count({ where: { itemId: item.id } })).toBe(1);
});

test("transitions on an uncertified 50+ piece answer the gate's exact problem", async () => {
  const marketplace = await prisma.marketplace.create({
    data: { name: "eBay", region: "INTERNATIONAL", feePercent: 13 },
  });
  const item = await prisma.item.create({
    data: {
      name: "Cermin Ukir Kuno",
      category: "FURNITURE",
      state: "CATALOGED",
      fiftyYearsOld: true,
      attributes: { material: "Kayu", heightCm: 100, widthCm: 50, depthCm: 10 },
      photos: { create: { publicId: "antiques/items/p2", format: "jpg", width: 10, height: 10, position: 1 } },
      listings: {
        create: { marketplaceId: marketplace.id, price: "25.00", currency: "USD", status: "ACTIVE" },
      },
    },
  });

  const response = await transitionsPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/transitions`, { target: "LISTED" }, bearer(writerOnlyToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(response.status).toBe(409);
  const body = (await problemOf(response)) as { code?: string; detail?: string };
  expect(body.code).toBe("GATE_EXPORT_BLOCKED");
  expect(body.detail).toContain("cannot be offered internationally");
});

test("transitions honour an Idempotency-Key — a retried LISTED replays the stored answer", async () => {
  const item = await prisma.item.create({
    data: {
      name: "Kursi Jati", category: "FURNITURE", state: "CATALOGED",
      fiftyYearsOld: true,
      attributes: { material: "Jati", heightCm: 100, widthCm: 50, depthCm: 50 },
      photos: { create: { publicId: "antiques/items/p3", format: "jpg", width: 10, height: 10, position: 1 } },
      listings: { create: { price: "1", currency: "IDR", status: "ACTIVE", marketplace: { create: { name: "T1", region: "DOMESTIC", feePercent: 1 } } } },
    },
  });
  const headers = { ...bearer(writerOnlyToken), "idempotency-key": "trip-1" };
  const path = `/api/v1/items/${item.id}/transitions`;

  const first = await transitionsPOST(jsonRequest("POST", path, { target: "LISTED" }, headers), {
    params: Promise.resolve({ id: item.id }),
  });
  expect(first.status).toBe(200);

  const retry = await transitionsPOST(jsonRequest("POST", path, { target: "LISTED" }, headers), {
    params: Promise.resolve({ id: item.id }),
  });
  expect(retry.status).toBe(200);
  expect(retry.headers.get("idempotency-replayed")).toBe("true");
  expect(await prisma.lifecycleEvent.count({ where: { itemId: item.id, state: "LISTED" } })).toBe(1);
});

test("listing creation forces the marketplace's currency; a wrong one refuses", async () => {
  const { item } = await seedReservedWithActiveListing();
  const intl = await prisma.marketplace.create({
    data: { name: "eBay", region: "INTERNATIONAL", feePercent: 13 },
  });
  const wrong = await listingsPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/listings`, { marketplaceId: intl.id, amount: "25.00", currency: "IDR" }, bearer(writerOnlyToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(wrong.status).toBe(422);
  expect(((await problemOf(wrong)) as { detail?: string }).detail).toContain("marketplace currency in your FX settings");
});

test("a missing item is 404 on every money write", async () => {
  const cases = [
    () => salePUT(jsonRequest("PUT", "/api/v1/items/nope/sale", { amount: "1", currency: "IDR", marketplaceId: "x", soldOn: "2026-01-01" }, bearer(bothToken)), { params: Promise.resolve({ id: "nope" }) }),
    () => transitionsPOST(jsonRequest("POST", "/api/v1/items/nope/transitions", { target: "LISTED" }, bearer(writerOnlyToken)), { params: Promise.resolve({ id: "nope" }) }),
    () => valuationsPOST(jsonRequest("POST", "/api/v1/items/nope/valuations", { minAmount: "1", maxAmount: "2", currency: "IDR" }, bearer(bothToken)), { params: Promise.resolve({ id: "nope" }) }),
    () => comparablesPOST(jsonRequest("POST", "/api/v1/items/nope/comparables", { source: "x", soldOn: "2026-01-01", amount: "1", currency: "IDR" }, bearer(bothToken)), { params: Promise.resolve({ id: "nope" }) }),
    () => listingsPOST(jsonRequest("POST", "/api/v1/items/nope/listings", { marketplaceId: "x", amount: "1", currency: "IDR" }, bearer(writerOnlyToken)), { params: Promise.resolve({ id: "nope" }) }),
  ];
  for (const run of cases) {
    const response = await run();
    expect(response.status).toBe(404);
    expect((await problemOf(response)).code).toBe("NOT_FOUND");
  }
});

test("comparable evidence removal needs the same pairing; an unknown id is 404", async () => {
  const paired = await comparableDELETE(
    new Request(`${BASE}/api/v1/comparables/nope`, { method: "DELETE", headers: bearer(writerOnlyToken) }),
    { params: Promise.resolve({ id: "nope" }) }
  );
  expect(paired.status).toBe(403);

  const gone = await comparableDELETE(
    new Request(`${BASE}/api/v1/comparables/nope`, { method: "DELETE", headers: bearer(bothToken) }),
    { params: Promise.resolve({ id: "nope" }) }
  );
  expect(gone.status).toBe(404);
  expect((await problemOf(gone)).code).toBe("NOT_FOUND");
});

test("the rate limiter counts every write route against the same 30/min window", async () => {
  const { item, marketplace } = await seedReservedWithActiveListing();
  await prisma.apiToken.update({
    where: { id: writerTokenId },
    data: { writeWindowStartedAt: new Date(), writeWindowCount: 30 },
  });
  const response = await salePUT(
    jsonRequest("PUT", `/api/v1/items/${item.id}/sale`, { amount: "1", currency: "IDR", marketplaceId: marketplace.id, soldOn: "2026-11-16" }, bearer(bothToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(response.status).toBe(429);
  expect(response.headers.get("ratelimit-limit")).toBe("30");
});
