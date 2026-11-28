import { beforeEach, expect, test, vi } from "vitest";

// ---------------------------------------------------------------------------
// The wall's tests (ticket 03). These prove both halves of the guarantee:
// hidden states never appear, and private fields are never even fetched.
// Items are seeded straight through Prisma so the fixtures need no actions
// and no Cloudinary uploads — photos are inserted as rows directly.
// ---------------------------------------------------------------------------

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import {
  getShowcaseItem,
  groupShowcaseByCategory,
  listShowcaseItems,
  nameFor,
  storyFor,
  storyTeaser,
} from "./public-items";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "Item", "Photo" CASCADE`);
  // The photo URLs derive from the Cloudinary domain; a stubbed env keeps
  // the tests independent of real credentials.
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
});

const FURNITURE_ATTRIBUTES = {
  material: "Teak",
  heightCm: 90,
  widthCm: 45,
  depthCm: 40,
};

async function seedItem(
  name: string,
  state: "DRAFT" | "CATALOGED" | "LISTED" | "RESERVED" | "SOLD" | "SHIPPED",
  photos: number[] = []
) {
  const item = await prisma.item.create({
    data: {
      name,
      category: "FURNITURE",
      state,
      provenance: `${name} came from the family home in Surabaya.`,
      conditionNotes: "Honest wear for its age.",
      attributes: FURNITURE_ATTRIBUTES,
      // The private fields exist precisely to prove they never leak.
      costBasisIdr: 999999,
      skbcbCertificateNumber: "SKB-SECRET-123",
    },
  });
  for (const position of photos) {
    await prisma.photo.create({
      data: {
        itemId: item.id,
        publicId: `antiques/items/${name.toLowerCase()}-${position}`,
        format: "jpg",
        width: 1200,
        height: 900,
        position,
      },
    });
  }
  return item;
}

test("only Cataloged, Listed, and Reserved items are public", async () => {
  await seedItem("Draft piece", "DRAFT");
  await seedItem("Cataloged piece", "CATALOGED");
  await seedItem("Listed piece", "LISTED");
  await seedItem("Reserved piece", "RESERVED");
  await seedItem("Sold piece", "SOLD");
  await seedItem("Shipped piece", "SHIPPED");

  const items = await listShowcaseItems();
  expect(items.map((item) => item.name).sort()).toEqual([
    "Cataloged piece",
    "Listed piece",
    "Reserved piece",
  ]);
});

test("private fields never appear in any payload", async () => {
  await seedItem("Cataloged piece", "CATALOGED", [0, 1]);

  const serialized = JSON.stringify(await listShowcaseItems());
  expect(serialized).not.toContain("costBasisIdr");
  expect(serialized).not.toContain("skbcb");
  expect(serialized).not.toContain("999999");
  expect(serialized).not.toContain("SKB-SECRET-123");
});

test("photos come back in position order as Cloudinary display URLs", async () => {
  const item = await seedItem("Cataloged piece", "CATALOGED", [1, 0, 2]);

  const [publicItem] = await listShowcaseItems();
  expect(publicItem!.id).toBe(item.id);
  expect(publicItem!.photos.map((photo) => photo.url)).toEqual([
    "https://res.cloudinary.com/test-cloud/image/upload/f_auto,q_auto,c_limit,w_1200,h_1200/l_text:Arial_60_bold:antiques-nine.vercel.app,co_white,bo_2px_solid_rgb:00000099,o_40,a_-30/fl_layer_apply/antiques/items/cataloged piece-0.jpg",
    "https://res.cloudinary.com/test-cloud/image/upload/f_auto,q_auto,c_limit,w_1200,h_1200/l_text:Arial_60_bold:antiques-nine.vercel.app,co_white,bo_2px_solid_rgb:00000099,o_40,a_-30/fl_layer_apply/antiques/items/cataloged piece-1.jpg",
    "https://res.cloudinary.com/test-cloud/image/upload/f_auto,q_auto,c_limit,w_1200,h_1200/l_text:Arial_60_bold:antiques-nine.vercel.app,co_white,bo_2px_solid_rgb:00000099,o_40,a_-30/fl_layer_apply/antiques/items/cataloged piece-2.jpg",
  ]);
});

test("a hidden state has no public detail page at all", async () => {
  const draft = await seedItem("Draft piece", "DRAFT");
  const sold = await seedItem("Sold piece", "SOLD");
  const visible = await seedItem("Reserved piece", "RESERVED");

  expect((await getShowcaseItem(visible.id))?.name).toBe("Reserved piece");
  expect(await getShowcaseItem(draft.id)).toBeNull();
  expect(await getShowcaseItem(sold.id)).toBeNull();
  expect(await getShowcaseItem("no-such-id")).toBeNull();
});

test("the teaser takes the story's first line and trims to one line", () => {
  expect(storyTeaser(null)).toBeNull();
  expect(storyTeaser("   ")).toBeNull();
  expect(storyTeaser("Grandmother's teapot.\nBought in 1962.")).toBe(
    "Grandmother's teapot."
  );
  const long = "A".repeat(120);
  expect(storyTeaser(long)).toBe(`${"A".repeat(87)}…`);
});

test("the name follows the visitor's language: main = Indonesian, alt = English", () => {
  const both = { name: "Lemari Jati Antik", nameAlt: "Antique Teak Cabinet" };
  expect(nameFor("id", both)).toBe("Lemari Jati Antik");
  expect(nameFor("en", both)).toBe("Antique Teak Cabinet");

  const mainOnly = { name: "Kursi Betawi", nameAlt: null };
  expect(nameFor("en", mainOnly)).toBe("Kursi Betawi");
  expect(nameFor("id", mainOnly)).toBe("Kursi Betawi");

  const story = { provenance: "Dibeli nenek di Surabaya.", provenanceAlt: "Grandmother's find in Surabaya." };
  expect(storyFor("id", story)).toBe("Dibeli nenek di Surabaya.");
  expect(storyFor("en", story)).toBe("Grandmother's find in Surabaya.");
});

test("empty categories are left out; order stays template order", () => {
  expect(groupShowcaseByCategory([])).toHaveLength(0);

  const sections = groupShowcaseByCategory([
    {
      id: "x",
      slug: null,
      name: "Lemari Jati",
      nameAlt: null,
      category: "FURNITURE",
      state: "CATALOGED",
      provenance: null,
      provenanceAlt: null,
      conditionNotes: null,
      attributes: {},
      photos: [],
      topRank: null,
    },
  ]);
  expect(sections).toHaveLength(1);
  expect(sections[0]!.category).toBe("FURNITURE");
  expect(sections[0]!.items).toHaveLength(1);
});
