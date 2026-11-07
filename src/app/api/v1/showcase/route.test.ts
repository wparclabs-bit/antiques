import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { GET } from "./route";
import { prisma } from "@/lib/db";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "ShowcaseSetting" CASCADE`
  );
});

test("the showcase payload is public — no token, no finance data, ever", async () => {
  await prisma.showcaseSetting.create({
    data: { id: "main", collectionName: "Our Indonesian Antiques" },
  });
  await prisma.item.create({
    data: {
      name: "Jati Teak Cabinet",
      category: "FURNITURE",
      state: "CATALOGED",
      attributes: { material: "Teak" },
      provenance: "The story.",
    },
  });

  const response = await GET();

  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("s-maxage=60");
  expect(response.headers.get("x-request-id")).toBeTruthy();

  const body = (await response.json()) as Record<string, unknown>;
  expect(body.collectionName).toBe("Our Indonesian Antiques");
  expect(Array.isArray(body.topPicks)).toBe(true);
  const furniture = (body.categories as { name: string; piecesCount: number }[]).find(
    (c) => c.name === "Furniture"
  );
  expect(furniture?.piecesCount).toBe(1);
  // The privacy wall holds on the wire too.
  expect(JSON.stringify(body)).not.toContain("costBasis");
});
