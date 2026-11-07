import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { GET } from "./route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

let token = "";
let financeToken = "";

  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo" CASCADE`
  );
  const reader = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "reader",
      prefix: reader.prefix,
      tokenHash: reader.hash,
      scopes: ["catalog:read"],
    },
  });
  token = reader.token;

  const finance = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "finance",
      prefix: finance.prefix,
      tokenHash: finance.hash,
      scopes: ["catalog:read", "finance:read"],
    },
  });
  financeToken = finance.token;
});

function get(path: string, bearer: string) {
  return GET(
    new Request(`https://antiques-nine.vercel.app${path}`, {
      headers: { authorization: `Bearer ${bearer}` },
    }),
    { params: Promise.resolve({ id: path.split("/").pop()! }) }
  );
}

async function seedItem() {
  return prisma.item.create({
    data: {
      name: "Jati Teak Cabinet",
      category: "FURNITURE",
      state: "CATALOGED",
      costBasisIdr: 4_500_000,
      attributes: { material: "Teak" },
    },
  });
}

test("200 with the item detail and a row-derived ETag", async () => {
  const item = await seedItem();
  const response = await get(`/api/v1/items/${item.id}`, financeToken);

  expect(response.status).toBe(200);
  const etag = response.headers.get("etag")!;
  expect(etag).toMatch(/^W\/"/);

  const body = (await response.json()) as Record<string, unknown>;
  expect(body.name).toBe("Jati Teak Cabinet");
  expect(body.updatedAt).toBeTruthy();
});

test("304 when If-None-Match matches, 200 again after an edit changes updatedAt", async () => {
  const item = await seedItem();
  const first = await get(`/api/v1/items/${item.id}`, financeToken);
  const etag = first.headers.get("etag")!;

  const cached = await GET(
    new Request(`https://x/api/v1/items/${item.id}`, {
      headers: { authorization: `Bearer ${financeToken}`, "if-none-match": etag },
    }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(cached.status).toBe(304);

  // An edit bumps updatedAt → the ETag rotates → 200 again.
  await new Promise((r) => setTimeout(r, 5));
  await prisma.item.update({
    where: { id: item.id },
    data: { conditionNotes: "Updated." },
  });
  const after = await get(`/api/v1/items/${item.id}`, financeToken);
  expect(after.status).toBe(200);
  expect(after.headers.get("etag")).not.toBe(etag);
});

test("404 problem+json for an unknown id", async () => {
  const response = await get("/api/v1/items/no-such-id", financeToken);
  expect(response.status).toBe(404);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.code).toBe("NOT_FOUND");
  expect(body.requestId).toBeTruthy();
});

test("finance stripped without finance:read", async () => {
  const item = await seedItem();
  const response = await get(`/api/v1/items/${item.id}`, token);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.costBasisIdr).toBeUndefined();
  expect(body._omitted).toEqual(["finance"]);
});
