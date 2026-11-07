import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { GET as itemsGET } from "@/app/api/v1/items/route";
import { GET as showcaseGET } from "@/app/api/v1/showcase/route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

// Phase 3 PR 3.3 — contract tests (file 15 §3.3). The shapes mirror
// docs/architecture/04_OPENAPI.yaml (amended this PR: ItemSummary,
// Item.skbcb.scanUrl, Item.photos); the redocly lint gate keeps the spec
// itself valid, these tests keep the WIRE honest against it.

let fullToken = "";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo", "Marketplace", "Sale", "ShowcaseSetting" CASCADE`
  );
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "contract",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read", "finance:read"],
    },
  });
  fullToken = minted.token;
});

function get(path: string) {
  return itemsGET(
    new Request(`https://antiques-nine.vercel.app${path}`, {
      headers: { authorization: `Bearer ${fullToken}` },
    })
  );
}

async function seedItems(count: number) {
  for (let i = 0; i < count; i++) {
    await prisma.item.create({
      data: {
        name: `Piece ${i}`,
        category: "FURNITURE",
        state: "CATALOGED",
        attributes: { material: "Teak" },
        costBasisIdr: 1_000_000,
      },
    });
  }
}

test("contract: GET /v1/items matches ItemPage (ItemSummary rows + CursorMeta)", async () => {
  await seedItems(2);
  const response = await get("/api/v1/items");
  const body = (await response.json()) as Record<string, unknown>;

  // ItemPage: exactly { data, meta }
  expect(Object.keys(body).sort()).toEqual(["data", "meta"]);

  const meta = body.meta as Record<string, unknown>;
  // CursorMeta: exactly { nextCursor, hasMore, limit }
  expect(Object.keys(meta).sort()).toEqual(["hasMore", "limit", "nextCursor"]);
  expect(meta.hasMore).toBeTypeOf("boolean");
  expect(meta.limit).toBeTypeOf("number");
  // No cursor when the whole catalog fit the page; non-empty when more
  // remains (proven by the pagination walk in the route suite).
  expect(meta.nextCursor === null || typeof meta.nextCursor === "string").toBe(true);

  const rows = body.data as Record<string, unknown>[];
  for (const row of rows) {
    // ItemSummary: the documented key set — no finance leak, no extras.
    // _omitted is OPTIONAL in the contract: present only on stripped rows
    // (proven by the stripped-row test below).
    expect(Object.keys(row).sort()).toEqual([
      "category",
      "costBasisIdr",
      "fiftyYearsOld",
      "id",
      "name",
      "photoCount",
      "provenance",
      "sale",
      "slug",
      "state",
      "thumbnailUrl",
    ]);
    expect(row._omitted).toBeUndefined();
    expect(row.category).toBeTypeOf("string");
    expect(row.photoCount).toBeTypeOf("number");
    expect(row.sale === null || typeof row.sale === "object").toBe(true);
  }
});

test("contract: the stripped row carries _omitted: [finance] and no money keys", async () => {
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "reader",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read"],
    },
  });
  await seedItems(1);

  const response = await itemsGET(
    new Request("https://antiques-nine.vercel.app/api/v1/items", {
      headers: { authorization: `Bearer ${minted.token}` },
    })
  );
  const body = (await response.json()) as { data: Record<string, unknown>[] };
  const row = body.data[0];
  expect(row._omitted).toEqual(["finance"]);
  expect(row.costBasisIdr).toBeUndefined();
  expect(row.sale).toBeUndefined();
});

test("contract: GET /v1/showcase matches ShowcaseLanding", async () => {
  await prisma.showcaseSetting.create({
    data: { id: "main", collectionName: "Our Indonesian Antiques" },
  });
  await prisma.item.create({
    data: {
      name: "Star",
      slug: "star",
      category: "FURNITURE",
      state: "CATALOGED",
      attributes: {},
      topRank: 1,
    },
  });

  const response = await showcaseGET();
  const body = (await response.json()) as Record<string, unknown>;

  // ShowcaseLanding: exactly { collectionName, tagline, heroImageUrl, topPicks, categories }
  expect(Object.keys(body).sort()).toEqual([
    "categories",
    "collectionName",
    "heroImageUrl",
    "tagline",
    "topPicks",
  ]);
  const pick = (body.topPicks as Record<string, unknown>[])[0];
  // ShowcasePiece key set
  expect(Object.keys(pick).sort()).toEqual([
    "attributes",
    "category",
    "name",
    "nameAlt",
    "photos",
    "slug",
    "story",
    "storyAlt",
  ]);
  for (const photo of pick.photos as Record<string, unknown>[]) {
    expect(Object.keys(photo).sort()).toEqual(["deliveryUrl", "position"]);
  }
  const category = (body.categories as Record<string, unknown>[])[0];
  expect(Object.keys(category).sort()).toEqual(["name", "piecesCount", "slug"]);
});
