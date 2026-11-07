import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { GET as showcaseGET } from "@/app/api/v1/showcase/route";
import { GET as itemsGET } from "@/app/api/v1/items/route";
import { GET as itemGET } from "@/app/api/v1/items/[id]/route";
import { GET as photosGET } from "@/app/api/v1/items/[id]/photos/route";
import { GET as healthGET } from "@/app/api/health/route";
import { prisma } from "@/lib/db";
import { generateApiToken, hashApiToken } from "@/lib/auth/api-auth";

// Phase 3 PR 3.3 — the authz sweep: EVERY /api/v1 route, walked with three
// principals. One table, one loop, no route left behind.

const ITEM_ID = "some-item-id";

const ROUTES: Array<{
  name: string;
  auth: "none" | "catalog:read";
  call: (bearer?: string) => Promise<Response>;
}> = [
  {
    name: "GET /api/v1/showcase",
    auth: "none",
    call: () => showcaseGET(),
  },
  {
    name: "GET /api/v1/items",
    auth: "catalog:read",
    call: (bearer) => itemsGET(
      new Request("https://x/api/v1/items", {
        headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
      })
    ),
  },
  {
    name: "GET /api/v1/items/{id}",
    auth: "catalog:read",
    call: (bearer) => itemGET(
      new Request(`https://x/api/v1/items/${ITEM_ID}`, {
        headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
      }),
      { params: Promise.resolve({ id: ITEM_ID }) }
    ),
  },
  {
    name: "GET /api/v1/items/{id}/photos",
    auth: "catalog:read",
    call: (bearer) => photosGET(
      new Request(`https://x/api/v1/items/${ITEM_ID}/photos`, {
        headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
      }),
      { params: Promise.resolve({ id: ITEM_ID }) }
    ),
  },
];

let catalogToken = "";
let revokedToken = "";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "ApiToken", "Item" CASCADE`);
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "sweep-reader",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read"],
    },
  });
  catalogToken = minted.token;

  const dead = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "sweep-revoked",
      prefix: dead.prefix,
      tokenHash: hashApiToken(dead.token),
      scopes: ["catalog:read"],
      revokedAt: new Date(),
    },
  });
  revokedToken = dead.token;
});

test("anonymous callers: 401 on every token route, 200 on the public two", async () => {
  for (const route of ROUTES) {
    const response = await route.call();
    if (route.auth === "none") {
      expect([200, 404]).toContain(response.status);
    } else {
      expect(response.status, route.name).toBe(401);
      const body = (await response.json()) as { code?: string };
      expect(body.code, route.name).toBe("UNAUTHENTICATED");
    }
  }
  // The public two, explicitly:
  expect((await showcaseGET()).status).toBe(200);
  expect((await healthGET()).status).toBe(200);
});

test("a catalog:read token: 200/404 on catalog routes (404 = unknown id, not authz)", async () => {
  for (const route of ROUTES) {
    const response = await route.call(catalogToken);
    if (route.auth === "catalog:read") {
      // ITEM_ID doesn't exist → the data routes answer 404 (which proves
      // authz PASSED — the route reached its data layer, not the gate).
      expect([200, 404]).toContain(response.status);
      expect(response.status, route.name).not.toBe(401);
      expect(response.status, route.name).not.toBe(403);
    } else {
      expect(response.status, route.name).toBe(200);
    }
  }
});

test("a revoked token is 401 on every token route — revocation is immediate", async () => {
  for (const route of ROUTES) {
    if (route.auth === "none") continue;
    const response = await route.call(revokedToken);
    expect(response.status, route.name).toBe(401);
    const body = (await response.json()) as { code?: string };
    expect(body.code, route.name).toBe("UNAUTHENTICATED");
  }
});
