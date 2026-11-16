import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/auth/errors";
import { buildItemsExport } from "@/lib/export/api-export";
import type { Principal } from "@/lib/catalog/service";
import JSZip from "jszip";

// Phase 4 (PR 4.4): the export route's use-case. photos-zip bundles one
// folder per piece in the BACKUP naming (<slug>/<slug>-N.<ext>); listing
// kits carry the package text per piece. The honesty policy is the
// cockpit's: a piece with nothing exportable is skipped into the
// manifest, and a selection where NOTHING made it in is null (→ 404),
// never an empty zip that would look like success.

const EXPORTER: Principal = {
  kind: "token",
  row: { id: "tok-export", name: "exporter", scopes: ["export:run"] },
};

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
          // fetchPhotoBytes reads content-length before buffering.
          headers: { get: () => "1000" },
          arrayBuffer: async () => new Uint8Array([downloads]).buffer,
        };
      }
      return { ok: true, json: async () => ({ result: "ok" }) };
    })
  );
}

async function seedCatalogedItem(name: string, photoCount = 2) {
  return prisma.item.create({
    data: {
      name,
      category: "FURNITURE",
      state: "CATALOGED",
      fiftyYearsOld: true,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      attributes: { material: "Teak", heightCm: 100, widthCm: 50, depthCm: 40 },
      photos: {
        create: Array.from({ length: photoCount }, (_, index) => ({
          publicId: `antiques/items/${name.toLowerCase().replace(/\s+/g, "-")}-${index + 1}`,
          format: "jpg",
          width: 100,
          height: 100,
          position: index + 1,
        })),
      },
    },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "Listing", "Marketplace", "AuditEvent", "User" CASCADE`
  );
  configurePhotoStorage();
  stubCloudinaryApi();
});

test("a token without export:run is refused", async () => {
  const reader: Principal = { kind: "token", row: { id: "t", name: "r", scopes: ["catalog:read"] } };
  await expect(
    buildItemsExport(reader, { kind: "photos-zip", itemIds: ["x"] })
  ).rejects.toThrow(ForbiddenError);
});

test("the request shape is validated: unknown kind, empty or oversized selection", async () => {
  await expect(
    buildItemsExport(EXPORTER, { kind: "everything", itemIds: ["x"] })
  ).rejects.toThrow(/Unknown export kind/);
  await expect(
    buildItemsExport(EXPORTER, { kind: "photos-zip", itemIds: [] })
  ).rejects.toThrow(/1–25 item ids/);
  await expect(
    buildItemsExport(EXPORTER, {
      kind: "photos-zip",
      itemIds: Array.from({ length: 26 }, (_, i) => `id-${i}`),
    })
  ).rejects.toThrow(/1–25 item ids/);
});

test("photos-zip: one folder per piece in the backup naming, originals inside", async () => {
  const item = await seedCatalogedItem("Meja Konsul");

  const bundle = await buildItemsExport(EXPORTER, {
    kind: "photos-zip",
    itemIds: [item.id],
  });

  expect(bundle?.filename).toBe("meja-konsul.zip");
  const zip = await JSZip.loadAsync(bundle!.bytes);
  const names = Object.keys(zip.files).filter((name) => !name.endsWith("/"));
  expect(names).toEqual([
    "meja-konsul/meja-konsul-1.jpg",
    "meja-konsul/meja-konsul-2.jpg",
  ]);
});

test("photos-zip: a multi-piece selection bundles folders and names the archive for the batch", async () => {
  const a = await seedCatalogedItem("Meja Konsul");
  const b = await seedCatalogedItem("Kursi Jati", 1);

  const bundle = await buildItemsExport(EXPORTER, {
    kind: "photos-zip",
    itemIds: [a.id, b.id],
  });
  expect(bundle?.filename).toBe("antiques-photos-export.zip");
  const zip = await JSZip.loadAsync(bundle!.bytes);
  const names = Object.keys(zip.files).filter((name) => !name.endsWith("/"));
  expect(names.some((name) => name.startsWith("meja-konsul/"))).toBe(true);
  expect(names.some((name) => name.startsWith("kursi-jati/"))).toBe(true);
});

test("drafts and photo-less pieces are skipped into the manifest; a selection with nothing exportable is null", async () => {
  const cataloged = await seedCatalogedItem("Meja Konsul");
  const draft = await prisma.item.create({
    data: {
      name: "Kursi Draf",
      category: "FURNITURE",
      state: "DRAFT",
      fiftyYearsOld: true,
      attributes: {},
    },
  });

  const bundle = await buildItemsExport(EXPORTER, {
    kind: "photos-zip",
    itemIds: [cataloged.id, draft.id],
  });
  expect(bundle?.filename).toBe("antiques-photos-export.zip");
  const zip = await JSZip.loadAsync(bundle!.bytes);
  expect(zip.file("manifest.txt")).not.toBeNull();
  const manifest = (await zip.file("manifest.txt")!.async("string")) as string;
  expect(manifest).toContain("Kursi Draf");

  expect(
    await buildItemsExport(EXPORTER, { kind: "photos-zip", itemIds: [draft.id] })
  ).toBeNull();
});

test("listing-kit: the piece's package text rides beside its photos", async () => {
  const marketplace = await prisma.marketplace.create({
    data: { name: "eBay", region: "INTERNATIONAL", feePercent: 13 },
  });
  const item = await seedCatalogedItem("Meja Konsul");
  await prisma.listing.create({
    data: { itemId: item.id, marketplaceId: marketplace.id, price: "240.00", currency: "USD", status: "ACTIVE" },
  });

  const bundle = await buildItemsExport(EXPORTER, {
    kind: "listing-kit",
    itemIds: [item.id],
  });

  expect(bundle?.filename).toContain("meja-konsul");
  expect(bundle?.filename).toContain("ebay");
  const zip = await JSZip.loadAsync(bundle!.bytes);
  const names = Object.keys(zip.files).filter((name) => !name.endsWith("/"));
  expect(names.some((name) => name.endsWith("listing.txt"))).toBe(true);
  expect(names.some((name) => name.endsWith("photo-1.jpg"))).toBe(true);
});

test("an unknown item id vanishes from the selection like any unexportable piece", async () => {
  const item = await seedCatalogedItem("Meja Konsul");
  const bundle = await buildItemsExport(EXPORTER, {
    kind: "photos-zip",
    itemIds: [item.id, "ghost-id"],
  });
  const zip = await JSZip.loadAsync(bundle!.bytes);
  const manifest = (await zip.file("manifest.txt")!.async("string")) as string;
  expect(manifest).toContain("ghost-id");
});
