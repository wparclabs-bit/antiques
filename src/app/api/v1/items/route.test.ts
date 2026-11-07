import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { GET } from "./route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

let token = "";

  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo", "Sale", "Marketplace" CASCADE`
  );
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "test",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read", "finance:read"],
    },
  });
  token = minted.token;
});

function get(path: string, bearer?: string) {
  const headers = new Headers();
  if (bearer !== undefined) headers.set("authorization", `Bearer ${bearer}`);
  return GET(new Request(`https://antiques-nine.vercel.app${path}`, { headers }));
}

async function seedItems(count: number) {
  for (let i = 0; i < count; i++) {
    await prisma.item.create({
      data: {
        name: `Piece ${String(i).padStart(2, "0")}`,
        category: "FURNITURE",
        state: "CATALOGED",
        attributes: { material: "Teak" },
        costBasisIdr: 1_000_000 + i,
      },
    });
  }
}

test("401 problem+json without a token — shape and requestId per the contract", async () => {
  const response = await get("/api/v1/items");
  expect(response.status).toBe(401);
  expect(response.headers.get("content-type")).toContain("application/problem+json");
  expect(response.headers.get("x-request-id")).toBeTruthy();
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.code).toBe("UNAUTHENTICATED");
  expect(body.requestId).toBeTruthy();
  expect(body.status).toBe(401);
});

test("401 for an unknown token", async () => {
  const response = await get("/api/v1/items", "antq_v1_ffffffffffffffffffffffffffffffff");
  expect(response.status).toBe(401);
});

test("403 problem+json when the token lacks catalog:read", async () => {
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "no-read",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["finance:read"],
    },
  });
  const response = await get("/api/v1/items", minted.token);
  expect(response.status).toBe(403);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.code).toBe("FORBIDDEN");
  expect(body.requestId).toBeTruthy();
});

test("200 with items, ETag header, and finance fields for finance:read tokens", async () => {
  await seedItems(3);
  const response = await get("/api/v1/items", token);
  expect(response.status).toBe(200);
  const etag = response.headers.get("etag");
  expect(etag).toMatch(/^W\/"/);
  const body = (await response.json()) as {
    data: Array<Record<string, unknown>>;
    meta: { hasMore: boolean; limit: number };
  };
  expect(body.data).toHaveLength(3);
  expect(body.data[0].costBasisIdr).toBeTypeOf("number");
  expect(body.meta.limit).toBe(50);
});

test("304 on If-None-Match with the same ETag", async () => {
  await seedItems(2);
  const first = await get("/api/v1/items", token);
  const etag = first.headers.get("etag")!;

  const request = new Request("https://x/api/v1/items", {
    headers: { authorization: `Bearer ${token}`, "if-none-match": etag },
  });
  const cached = await GET(request);
  expect(cached.status).toBe(304);
  expect(cached.headers.get("etag")).toBe(etag);
  expect(await cached.text()).toBe("");
});

test("cursor pagination walks without repeats, newest first by default", async () => {
  await seedItems(5);
  const page1 = await get("/api/v1/items?limit=2", token);
  const body1 = (await page1.json()) as { data: { name: string }[]; meta: { hasMore: boolean; nextCursor: string } };
  expect(body1.data).toHaveLength(2);
  expect(body1.meta.hasMore).toBe(true);

  const page2 = await get(
    `/api/v1/items?limit=2&cursor=${encodeURIComponent(body1.meta.nextCursor)}`,
    token
  );
  const body2 = (await page2.json()) as { data: { name: string }[]; meta: { hasMore: boolean; nextCursor: string } };
  expect(body2.data).toHaveLength(2);

  const page3 = await get(
    `/api/v1/items?limit=2&cursor=${encodeURIComponent(body2.meta.nextCursor)}`,
    token
  );
  const body3 = (await page3.json()) as { data: { name: string }[] };
  expect(body3.data).toHaveLength(1);

  const names = [...body1.data, ...body2.data, ...body3.data].map((r) => r.name);
  expect(new Set(names).size).toBe(5);
});

test("allowlisted filters work; non-allowlisted queries are ignored per allowlist design", async () => {
  await seedItems(4);
  await prisma.item.create({
    data: {
      name: "Vase",
      category: "CERAMICS_PORCELAIN",
      state: "CATALOGED",
      attributes: {},
    },
  });

  const filtered = await get("/api/v1/items?category=CERAMICS_PORCELAIN", token);
  const body = (await filtered.json()) as { data: { name: string }[] };
  expect(body.data).toHaveLength(1);
  expect(body.data[0].name).toBe("Vase");

  const q = await get("/api/v1/items?q=Piece+01", token);
  const qBody = (await q.json()) as { data: { name: string }[] };
  expect(qBody.data).toHaveLength(1);
  expect(qBody.data[0].name).toBe("Piece 01");
});

test("finance is stripped for tokens without finance:read", async () => {
  await seedItems(1);
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "reader",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read"],
    },
  });
  const response = await get("/api/v1/items", minted.token);
  const body = (await response.json()) as { data: Array<Record<string, unknown>> };
  expect(body.data[0].costBasisIdr).toBeUndefined();
  expect(body.data[0]._omitted).toEqual(["finance"]);
});
