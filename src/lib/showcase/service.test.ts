import { vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { getShowcaseLanding } from "./service";

// Phase 3 PR 3.2: the landing payload composes the EXISTING pure reads
// (settings + public-items projection) — the privacy wall is reused, never
// forked: no finance fields can appear here by construction.

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "ShowcaseSetting" CASCADE`
  );
});

test("the landing carries identity, top picks and category counts", async () => {
  await prisma.showcaseSetting.create({
    data: { id: "main", collectionName: "Our Indonesian Antiques" },
  });
  await prisma.item.create({
    data: {
      name: "Jati Teak Cabinet",
      category: "FURNITURE",
      state: "CATALOGED",
      attributes: { material: "Teak" },
      provenance: "From grandmother's house.",
    },
  });
  await prisma.item.create({
    data: {
      name: "Vase",
      category: "CERAMICS_PORCELAIN",
      state: "LISTED",
      attributes: {},
    },
  });

  const landing = await getShowcaseLanding();

  expect(landing.collectionName).toBe("Our Indonesian Antiques");
  expect(landing.topPicks).toEqual([]); // nothing has a top rank yet
  const furniture = landing.categories.find((c) => c.name === "Furniture");
  expect(furniture?.piecesCount).toBe(1);
  expect(furniture?.slug).toBeTruthy();
});

test("a top-ranked piece lands in topPicks through the public projection", async () => {
  await prisma.showcaseSetting.create({
    data: { id: "main", collectionName: "C" },
  });
  await prisma.item.create({
    data: {
      name: "Star Piece",
      slug: "star-piece",
      category: "FURNITURE",
      state: "CATALOGED",
      attributes: {},
      topRank: 1,
      provenance: "The story.",
    },
  });

  const landing = await getShowcaseLanding();
  expect(landing.topPicks).toHaveLength(1);
  const pick = landing.topPicks[0];
  expect(pick.name).toBe("Star Piece");
  expect(pick.story).toBe("The story.");
  expect(pick.slug).toBeTruthy();
  // The privacy wall: no finance field can exist on a showcase piece.
  expect(JSON.stringify(pick)).not.toContain("costBasis");
});
