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
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "ApiToken", "Item", "Photo" CASCADE`);
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "reader",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read"],
    },
  });
  token = minted.token;
});

function get(path: string, bearer: string) {
  const id = path.split("/").slice(-2)[0]!;
  return GET(
    new Request(`https://antiques-nine.vercel.app${path}`, {
      headers: { authorization: `Bearer ${bearer}` },
    }),
    { params: Promise.resolve({ id }) }
  );
}

test("photos come back in position order with delivery URLs", async () => {
  const item = await prisma.item.create({
    data: {
      name: "Cabinet",
      category: "FURNITURE",
      state: "CATALOGED",
      attributes: {},
    },
  });
  await prisma.photo.createMany({
    data: [
      { itemId: item.id, publicId: "antiques/items/p2", format: "jpg", width: 10, height: 10, position: 2 },
      { itemId: item.id, publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 },
    ],
  });

  const response = await get(`/api/v1/items/${item.id}/photos`, token);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { data: { position: number; deliveryUrl: string }[] };
  expect(body.data.map((p) => p.position)).toEqual([1, 2]);
  expect(body.data[0].deliveryUrl).toContain("antiques/items/p1");
});

test("an unknown item is a 404 problem, not an empty list", async () => {
  const response = await get("/api/v1/items/no-such-id/photos", token);
  expect(response.status).toBe(404);
  const body = (await response.json()) as { code: string };
  expect(body.code).toBe("NOT_FOUND");
});
