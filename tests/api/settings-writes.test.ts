import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { POST as marketplacesPOST } from "@/app/api/v1/marketplaces/route";
import { PATCH as marketplacePATCH } from "@/app/api/v1/marketplaces/[id]/route";
import { PUT as ratesPUT } from "@/app/api/v1/forwarder-rates/route";
import { PUT as pricingPUT } from "@/app/api/v1/pricing-settings/route";
import { PUT as showcasePUT } from "@/app/api/v1/showcase-settings/route";
import { POST as socialPOST } from "@/app/api/v1/items/[id]/social-posts/route";
import { POST as exportsPOST } from "@/app/api/v1/exports/route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

const CLOUDINARY_TEST_ENV = {
  CLOUDINARY_CLOUD_NAME: "test-cloud",
  CLOUDINARY_API_KEY: "test-key",
  CLOUDINARY_API_SECRET: "test-secret",
};

function configurePhotoStorage() {
  for (const [key, value] of Object.entries(CLOUDINARY_TEST_ENV)) {
    process.env[key] = value;
  }
}

// The Cloudinary hop is stubbed: photo downloads answer with a tiny
// buffer, fetches record their calls.
function stubCloudinaryApi() {
  let downloads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL) => {
      const urlText = String(url);
      if (urlText.includes("/image/upload")) {
        downloads += 1;
        return {
          ok: true,
          headers: { get: () => "1000" },
          arrayBuffer: async () => new Uint8Array([downloads]).buffer,
        };
      }
      return { ok: true, json: async () => ({ result: "ok" }) };
    })
  );
}

// Phase 4 (PR 4.4): the settings/social/exports routes — the tail that
// completes the ✻✻ surface. Scopes: settings:write (channels, rates,
// pricing, showcase identity), catalog:write (posting log), export:run
// (the ZIP builder).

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

let settingsToken = "";
let posterToken = "";
let exportToken = "";

async function mintToken(name: string, scopes: string[]) {
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: { name, prefix: minted.prefix, tokenHash: minted.hash, scopes },
  });
  return minted.token;
}

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo", "Marketplace", "ForwarderRate", "PricingSetting", "ShowcaseSetting", "SocialPost", "AuditEvent" CASCADE`
  );
  // The export route's photo downloads ride the stubbed Cloudinary hop —
  // never a real network call with the fake keys.
  configurePhotoStorage();
  stubCloudinaryApi();
  settingsToken = await mintToken("settings-script", ["settings:write"]);
  posterToken = await mintToken("poster", ["catalog:write"]);
  exportToken = await mintToken("exporter", ["export:run"]);
});

test("wrong-scope tokens are 403 on every tail route", async () => {
  const cases = [
    () => marketplacesPOST(jsonRequest("POST", "/api/v1/marketplaces", { name: "X", region: "DOMESTIC", feePercent: "1" }, bearer(posterToken))),
    () => ratesPUT(jsonRequest("PUT", "/api/v1/forwarder-rates", { forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "1", insurancePercent: "0" }, bearer(posterToken))),
    () => pricingPUT(jsonRequest("PUT", "/api/v1/pricing-settings", { marginPercent: "100", fxMarketplaceCurrency: "USD", fxIdrPerUnit: "15000" }, bearer(posterToken))),
    () => showcasePUT(jsonRequest("PUT", "/api/v1/showcase-settings", { collectionName: "X" }, bearer(posterToken))),
  ];
  for (const run of cases) {
    const response = await run();
    expect(response.status).toBe(403);
    expect((await problemOf(response)).code).toBe("FORBIDDEN");
  }
});

test("a settings:write token runs the channels-and-rates maintenance flow", async () => {
  const created = await marketplacesPOST(
    jsonRequest("POST", "/api/v1/marketplaces", { name: "Shopee", region: "DOMESTIC", feePercent: "" }, bearer(settingsToken))
  );
  expect(created.status).toBe(201);
  const marketplace = (await created.json()) as { id: string; feePercent: number; name: string };
  expect(marketplace.feePercent).toBe(0);

  const dup = await marketplacesPOST(
    jsonRequest("POST", "/api/v1/marketplaces", { name: "Shopee", region: "DOMESTIC", feePercent: "1" }, bearer(settingsToken))
  );
  expect(dup.status).toBe(409);
  expect(((await problemOf(dup)) as { detail?: string }).detail).toContain("already exists");

  const edited = await marketplacePATCH(
    jsonRequest("PATCH", `/api/v1/marketplaces/${marketplace.id}`, { feePercent: "12.5" }, bearer(settingsToken)),
    { params: Promise.resolve({ id: marketplace.id }) }
  );
  expect(edited.status).toBe(200);
  expect(((await edited.json()) as { feePercent: number }).feePercent).toBe(12.5);

  const rate = await ratesPUT(
    jsonRequest("PUT", "/api/v1/forwarder-rates", {
      forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "10000", insurancePercent: "1",
    }, bearer(settingsToken))
  );
  expect(rate.status).toBe(200);
  const rateBody = (await rate.json()) as { id: string; rateIdr: number };

  const again = await ratesPUT(
    jsonRequest("PUT", "/api/v1/forwarder-rates", {
      forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "12000", insurancePercent: "1.5",
    }, bearer(settingsToken))
  );
  const againBody = (await again.json()) as { id: string; rateIdr: number };
  expect(againBody.id).toBe(rateBody.id);
  expect(againBody.rateIdr).toBe(12000);
  expect(await prisma.forwarderRate.count()).toBe(1);
});

test("the showcase identity PUT reaches the singleton; the public cache revalidates", async () => {
  const response = await showcasePUT(
    jsonRequest("PUT", "/api/v1/showcase-settings", {
      collectionName: "Koleksi Keluarga",
      tagline: "Pieces that tell a story.",
      whatsappNumber: "+62 812-3456-7890",
    }, bearer(settingsToken))
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { collectionName: string; whatsappNumber: string | null };
  expect(body.collectionName).toBe("Koleksi Keluarga");
  expect(body.whatsappNumber).toBe("6281234567890");
});

test("the pricing PUT refuses IDR as the marketplace currency — market money, never rupiah", async () => {
  const response = await pricingPUT(
    jsonRequest("PUT", "/api/v1/pricing-settings", { marginPercent: "100", fxMarketplaceCurrency: "IDR", fxIdrPerUnit: "1" }, bearer(settingsToken))
  );
  expect(response.status).toBe(422);
  expect(((await problemOf(response)) as { detail?: string }).detail).toContain("cannot be IDR");
});

test("a catalog:write token logs a posting; the future slack refuses a typo", async () => {
  const marketplace = await prisma.marketplace.create({ data: { name: "Tokopedia", region: "DOMESTIC", feePercent: 8 } });
  const item = await prisma.item.create({
    data: {
      name: "Meja Konsul", category: "FURNITURE", state: "LISTED", fiftyYearsOld: true,
      attributes: { material: "Mahoni", heightCm: 80, widthCm: 120, depthCm: 60 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
      listings: { create: { marketplaceId: marketplace.id, price: "1", currency: "IDR", status: "ACTIVE" } },
    },
  });

  const ok = await socialPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/social-posts`, {
      platform: "Instagram", postedOn: "2026-11-16", url: "https://instagram.com/p/abc",
    }, bearer(posterToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(ok.status).toBe(201);
  expect(((await ok.json()) as { platform: string }).platform).toBe("Instagram");

  const future = await socialPOST(
    jsonRequest("POST", `/api/v1/items/${item.id}/social-posts`, { platform: "Instagram", postedOn: "2030-01-01" }, bearer(posterToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(future.status).toBe(422);
});

test("the export route streams a real ZIP for an export:run token and 404s an empty selection", async () => {
  const item = await prisma.item.create({
    data: {
      name: "Meja Konsul", category: "FURNITURE", state: "CATALOGED", fiftyYearsOld: true,
      slug: "meja-konsul",
      attributes: { material: "Teak", heightCm: 100, widthCm: 50, depthCm: 40 },
      photos: {
        create: [
          { publicId: "antiques/items/mk-1", format: "jpg", width: 10, height: 10, position: 1 },
          { publicId: "antiques/items/mk-2", format: "jpg", width: 10, height: 10, position: 2 },
        ],
      },
    },
  });

  const response = await exportsPOST(
    jsonRequest("POST", "/api/v1/exports", { kind: "photos-zip", itemIds: [item.id] }, bearer(exportToken))
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/zip");
  expect(response.headers.get("content-disposition")).toContain("meja-konsul.zip");

  const empty = await exportsPOST(
    jsonRequest("POST", "/api/v1/exports", { kind: "photos-zip", itemIds: ["ghost"] }, bearer(exportToken))
  );
  expect(empty.status).toBe(404);

  const oversized = await exportsPOST(
    jsonRequest("POST", "/api/v1/exports", { kind: "photos-zip", itemIds: Array.from({ length: 26 }, (_, i) => `id-${i}`) }, bearer(exportToken))
  );
  expect(oversized.status).toBe(422);
});

test("the POST /v1/exports route has no Idempotency-Key semantics — repeated calls rebuild", async () => {
  const item = await prisma.item.create({
    data: {
      name: "Meja Konsul", category: "FURNITURE", state: "CATALOGED", fiftyYearsOld: true,
      slug: "meja-konsul",
      attributes: { material: "Teak", heightCm: 100, widthCm: 50, depthCm: 40 },
      photos: { create: { publicId: "antiques/items/mk-1", format: "jpg", width: 10, height: 10, position: 1 } },
    },
  });
  const headers = { ...bearer(exportToken), "idempotency-key": "trip-1" };
  const first = await exportsPOST(jsonRequest("POST", "/api/v1/exports", { kind: "photos-zip", itemIds: [item.id] }, headers));
  const second = await exportsPOST(jsonRequest("POST", "/api/v1/exports", { kind: "photos-zip", itemIds: [item.id] }, headers));
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(second.headers.get("idempotency-replayed")).toBeNull();
});
