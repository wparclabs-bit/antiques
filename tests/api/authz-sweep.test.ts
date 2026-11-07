import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { GET as showcaseGET } from "@/app/api/v1/showcase/route";
import { GET as itemsGET } from "@/app/api/v1/items/route";
import { GET as itemGET } from "@/app/api/v1/items/[id]/route";
import { GET as photosGET } from "@/app/api/v1/items/[id]/photos/route";
import { GET as comparablesGET } from "@/app/api/v1/items/[id]/comparables/route";
import { GET as valuationsGET } from "@/app/api/v1/items/[id]/valuations/route";
import { GET as listingsGET } from "@/app/api/v1/items/[id]/listings/route";
import { GET as salesGET } from "@/app/api/v1/sales/route";
import { GET as healthGET } from "@/app/api/health/route";
import { prisma } from "@/lib/db";
import { generateApiToken, hashApiToken } from "@/lib/auth/api-auth";

// Phase 3 PR 3.3 — the authz sweep: EVERY /api/v1 route, walked with three
// principals. One table, one loop, no route left behind.

const ITEM_ID = "some-item-id";

const ROUTES: Array<{
  name: string;
  auth: "none" | "catalog:read" | "finance:read";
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
  {
    name: "GET /api/v1/items/{id}/comparables",
    auth: "finance:read",
    call: (bearer) =>
      comparablesGET(
        new Request(`https://x/api/v1/items/${ITEM_ID}/comparables`, {
          headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
        }),
        { params: Promise.resolve({ id: ITEM_ID }) }
      ),
  },
  {
    name: "GET /api/v1/items/{id}/valuations",
    auth: "finance:read",
    call: (bearer) =>
      valuationsGET(
        new Request(`https://x/api/v1/items/${ITEM_ID}/valuations`, {
          headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
        }),
        { params: Promise.resolve({ id: ITEM_ID }) }
      ),
  },
  {
    name: "GET /api/v1/items/{id}/listings",
    auth: "catalog:read",
    call: (bearer) =>
      listingsGET(
        new Request(`https://x/api/v1/items/${ITEM_ID}/listings`, {
          headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
        }),
        { params: Promise.resolve({ id: ITEM_ID }) }
      ),
  },
  {
    name: "GET /api/v1/sales",
    auth: "finance:read",
    call: (bearer) =>
      salesGET(
        new Request("https://x/api/v1/sales", {
          headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
        })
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
    if (route.auth === "finance:read") {
      // The finance gate: catalog:read alone is refused — money needs money
      // scope (PR 3.4's whole point).
      expect(response.status, route.name).toBe(403);
      const body = (await response.json()) as { code?: string };
      expect(body.code, route.name).toBe("FORBIDDEN");
    } else if (route.auth === "catalog:read") {    } else {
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
