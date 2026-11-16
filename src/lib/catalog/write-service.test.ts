import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import {
  PhotoCapError,
  ValidationError,
} from "@/lib/catalog/errors";
import {
  createItemDraft,
  deleteItemDraft,
  addItemPhotos,
  removeItemPhoto,
  reorderItemPhotos,
  updateItemRecord,
} from "@/lib/catalog/write-service";
import { StaleMatchError } from "@/lib/catalog/errors";
import type { Principal } from "@/lib/catalog/service";
import type { ItemState } from "@/generated/prisma/enums";

// Phase 4 (PR 4.2): the catalog WRITE use-cases under both adapters. The
// FormData actions keep their exact behavior through the adapter (their
// suite pins it); this suite pins the seam the v1 routes call: scope
// enforcement, TOKEN audit rows, typed refusals carrying the UI's message
// strings, and the JSON-facing partial update.

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;

const USER: Principal = { kind: "user", user: OWNER };
const READER: Principal = {
  kind: "token",
  row: { id: "tok-read", name: "reader", scopes: ["catalog:read"] },
};
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "writer", scopes: ["catalog:write"] },
};

const CABINET_VALUES = {
  name: "Jati Teak Cabinet",
  nameAlt: null,
  category: "FURNITURE" as const,
  fiftyYearsOld: true,
  conditionNotes: null,
  provenance: "From grandmother's house in Bandung.",
  provenanceAlt: null,
  attributes: { material: "Teak", heightCm: 180, widthCm: 90, depthCm: 45 },
};

// Cloudinary is the one external service; the network hop is stubbed with
// realistic responses (the same seam the actions suite uses).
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
  let uploads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL) => {
      const urlText = String(url);
      if (urlText.endsWith("/image/destroy")) {
        return { ok: true, json: async () => ({ result: "ok" }) };
      }
      const id = ++uploads;
      return {
        ok: true,
        json: async () => ({
          public_id: `antiques/items/uploaded-${id}`,
          format: "jpg",
          width: 4000,
          height: 3000,
        }),
      };
    })
  );
}

function imageFile(name = "cabinet.jpg", type = "image/jpeg", bytes = 2048) {
  return new File([new Uint8Array(bytes)], name, { type });
}

async function seedCatalogedItem(overrides?: { state?: string; skbcb?: { number: string; scan: string } }) {
  return prisma.item.create({
    data: {
      name: "Meja Konsul",
      category: "FURNITURE",
      state: (overrides?.state ?? "CATALOGED") as ItemState,
      fiftyYearsOld: true,
      attributes: { material: "Mahoni", heightCm: 80, widthCm: 120, depthCm: 60 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 100, height: 100, position: 1 } },
      ...(overrides?.skbcb
        ? {
            skbcbCertificateNumber: overrides.skbcb.number,
            skbcbScanPublicId: overrides.skbcb.scan,
            skbcbScanFormat: "jpg",
          }
        : {}),
    },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "User", "Session", "Item", "Photo", "Listing", "Marketplace", "AuditEvent", "LifecycleEvent", "ApiToken" CASCADE`
  );
  vi.unstubAllEnvs();
});

// ---------------------------------------------------------------------------
// Scope enforcement
// ---------------------------------------------------------------------------

test("every write refuses a token without catalog:write — even a reader", async () => {
  const item = await seedCatalogedItem();
  await expect(createItemDraft(READER, CABINET_VALUES)).rejects.toThrow(ForbiddenError);
  await expect(updateItemRecord(READER, item.id, { name: "X" })).rejects.toThrow(ForbiddenError);
  await expect(deleteItemDraft(READER, item.id, "Meja Konsul")).rejects.toThrow(ForbiddenError);
  await expect(addItemPhotos(READER, item.id, [imageFile()])).rejects.toThrow(ForbiddenError);
  await expect(removeItemPhoto(READER, "photo-id")).rejects.toThrow(ForbiddenError);
  await expect(reorderItemPhotos(READER, item.id, ["photo-id"])).rejects.toThrow(ForbiddenError);
  // USER principals are the cockpit — signing in is the gate there.
  await expect(createItemDraft(USER, CABINET_VALUES, [])).resolves.toBeTruthy();
});

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

test("createItemDraft: a token's draft starts the lifecycle history and audits itself", async () => {
  const detail = await createItemDraft(WRITER, CABINET_VALUES, [], { requestId: "req_c1" });

  expect(detail.state).toBe("DRAFT");
  const row = await prisma.item.findUnique({ where: { id: detail.id } });
  expect(row?.slug).toBe("jati-teak-cabinet");

  const events = await prisma.lifecycleEvent.findMany({ where: { itemId: detail.id } });
  expect(events.map((event) => event.state)).toEqual(["DRAFT"]);

  const audits = await prisma.auditEvent.findMany();
  expect(audits).toHaveLength(1);
  expect(audits[0].actorType).toBe("TOKEN");
  expect(audits[0].actorId).toBe("tok-write");
  expect(audits[0].action).toBe("item.create");
  expect(audits[0].requestId).toBe("req_c1");
});

test("createItemDraft: the cockpit's user principal writes NO audit row (behavior preserved)", async () => {
  const detail = await createItemDraft(USER, CABINET_VALUES);
  expect(detail.state).toBe("DRAFT");
  expect(await prisma.auditEvent.count()).toBe(0);
});

// ---------------------------------------------------------------------------
// Update (the JSON-facing partial)
// ---------------------------------------------------------------------------

test("updateItemRecord: only the fields present in the patch change", async () => {
  const item = await seedCatalogedItem({ skbcb: { number: "SKB-1", scan: "antiques/certificates/s1" } });

  const updated = (await updateItemRecord(WRITER, item.id, {
    conditionNotes: "Small chip on the left leg.",
  }))!;

  expect(updated.conditionNotes).toBe("Small chip on the left leg.");
  expect(updated.name).toBe("Meja Konsul");
  expect(updated.attributes.material).toBe("Mahoni");
  const audits = await prisma.auditEvent.findMany();
  expect(audits).toHaveLength(1);
  expect(audits[0].actorType).toBe("TOKEN");
  expect(audits[0].action).toBe("item.update");
});

test("updateItemRecord: an unknown id returns null (the route answers 404)", async () => {
  expect(await updateItemRecord(WRITER, "no-such-id", { name: "X" })).toBeNull();
});

test("updateItemRecord: flipping the 50+ flag with a live international offer re-proves the gate", async () => {
  const item = await prisma.item.create({
    data: {
      name: "Cermin Tua",
      category: "FURNITURE",
      state: "LISTED",
      fiftyYearsOld: false,
      attributes: { material: "Kayu", heightCm: 100, widthCm: 50, depthCm: 10 },
      photos: { create: { publicId: "antiques/items/p2", format: "jpg", width: 10, height: 10, position: 1 } },
      listings: {
        create: {
          status: "ACTIVE",
          price: 100,
          currency: "USD",
          marketplace: { create: { name: "eBay", region: "INTERNATIONAL", feePercent: 13 } },
        },
      },
    },
  });

  await expect(
    updateItemRecord(WRITER, item.id, { fiftyYearsOld: true })
  ).rejects.toThrow(/cannot be offered internationally/);
});

test("updateItemRecord: an edit that would strand a live piece incomplete is refused", async () => {
  const item = await seedCatalogedItem();
  await expect(
    updateItemRecord(WRITER, item.id, { attributes: {} })
  ).rejects.toThrow(/must stay complete/);
});

test("updateItemRecord: a stale If-Match throws StaleMatchError; no match header means last-write-wins", async () => {
  const item = await seedCatalogedItem();

  const current = await prisma.item.findUnique({ where: { id: item.id } });
  const staleEtag = `W/"00000000000000000000000000000000"`;
  await expect(
    updateItemRecord(WRITER, item.id, { conditionNotes: "x" }, { ifMatch: staleEtag })
  ).rejects.toThrow(StaleMatchError);

  // Simulate a fresh read: the etag built from the row's updatedAt matches.
  const { weakEtag } = await import("@/lib/api/etag");
  const fresh = await updateItemRecord(
    WRITER,
    item.id,
    { conditionNotes: "Fresh edit." },
    { ifMatch: weakEtag({ updatedAt: current!.updatedAt }) }
  );
  expect(fresh!.conditionNotes).toBe("Fresh edit.");
});

// ---------------------------------------------------------------------------
// Delete (Owner-only in the cockpit; one role, so catalog:write here)
// ---------------------------------------------------------------------------

test("deleteItemDraft: a draft with the exact typed name is hard-deleted", async () => {
  const item = await seedCatalogedItem({ state: "DRAFT" });
  const result = await deleteItemDraft(WRITER, item.id, "Meja Konsul", { requestId: "req_d1" });
  expect(result).toEqual({ ok: true });
  expect(await prisma.item.findUnique({ where: { id: item.id } })).toBeNull();
  const audits = await prisma.auditEvent.findMany();
  expect(audits[0].action).toBe("item.delete");
});

test("deleteItemDraft: refusals carry the cockpit's exact strings", async () => {
  const live = await seedCatalogedItem();
  await expect(deleteItemDraft(WRITER, live.id, "Meja Konsul")).rejects.toThrow(
    /Only a Draft can be deleted — this piece is cataloged/
  );
  const draft = await seedCatalogedItem({ state: "DRAFT" });
  await expect(deleteItemDraft(WRITER, draft.id, "Wrong Name")).rejects.toThrow(
    /Type the piece's name exactly/
  );
  expect(await deleteItemDraft(WRITER, "no-such-id", "x")).toBeNull();
});

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

test("addItemPhotos: uploads land, positions continue, and the token's write is audited", async () => {
  configurePhotoStorage();
  stubCloudinaryApi();
  const item = await seedCatalogedItem();

  const photos = await addItemPhotos(WRITER, item.id, [imageFile("a.jpg"), imageFile("b.jpg")]);
  // The return is the item's FULL photo list — the seeded photo plus the
  // two uploads, positions continuing.
  expect(photos!.map((photo) => photo.position)).toEqual([1, 2, 3]);

  const audits = await prisma.auditEvent.findMany();
  expect(audits[0].action).toBe("item.photos.add");
});

test("addItemPhotos: a full item refuses before any upload (photo cap)", async () => {
  const item = await seedCatalogedItem();
  for (let i = 2; i <= 10; i += 1) {
    await prisma.photo.create({
      data: { itemId: item.id, publicId: `antiques/items/full-${i}`, format: "jpg", width: 10, height: 10, position: i },
    });
  }
  await expect(addItemPhotos(WRITER, item.id, [imageFile()])).rejects.toThrow(PhotoCapError);
});

test("addItemPhotos: a cap race inside the transaction rolls back and cleans its own uploads", async () => {
  configurePhotoStorage();
  stubCloudinaryApi();
  const item = await seedCatalogedItem();
  // 9 photos already: one slot left, but the race simulates a concurrent
  // winner taking it between the pre-check and the transaction.
  for (let i = 2; i <= 9; i += 1) {
    await prisma.photo.create({
      data: { itemId: item.id, publicId: `antiques/items/seeded-${i}`, format: "jpg", width: 10, height: 10, position: i },
    });
  }

  const originalTransaction = prisma.$transaction.bind(prisma);
  const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (fn) => {
    // The race winner takes the last slot between the pre-check and the tx.
    await prisma.photo.create({
      data: { itemId: item.id, publicId: "antiques/items/race-winner", format: "jpg", width: 10, height: 10, position: 10 },
    });
    return originalTransaction(fn as Parameters<typeof originalTransaction>[0]);
  });

  await expect(addItemPhotos(WRITER, item.id, [imageFile("late.jpg")])).rejects.toThrow(PhotoCapError);
  spy.mockRestore();

  expect(await prisma.photo.count({ where: { itemId: item.id } })).toBe(10);
});

test("addItemPhotos: an unknown item returns null (the route answers 404)", async () => {
  configurePhotoStorage();
  stubCloudinaryApi();
  expect(await addItemPhotos(WRITER, "no-such-id", [imageFile()])).toBeNull();
});

test("removeItemPhoto: a live piece keeps at least one photo; SOLD may drop to zero", async () => {
  configurePhotoStorage();
  stubCloudinaryApi();
  const live = await seedCatalogedItem();
  const photo = await prisma.photo.findFirst({ where: { itemId: live.id } });
  await expect(removeItemPhoto(WRITER, photo!.id)).rejects.toThrow(
    /keeps at least one photo/
  );

  const sold = await seedCatalogedItem({ state: "SOLD" });
  const soldPhoto = await prisma.photo.findFirst({ where: { itemId: sold.id } });
  expect(await removeItemPhoto(WRITER, soldPhoto!.id)).toEqual({ ok: true });
  expect(await removeItemPhoto(WRITER, "no-such-photo")).toBeNull();
});

test("reorderItemPhotos: the sent id list becomes the new position order", async () => {
  const item = await seedCatalogedItem();
  await prisma.photo.create({
    data: { itemId: item.id, publicId: "antiques/items/p2", format: "jpg", width: 10, height: 10, position: 2 },
  });
  const [first, second] = await prisma.photo.findMany({
    where: { itemId: item.id },
    orderBy: { position: "asc" },
  });

  const photos = await reorderItemPhotos(WRITER, item.id, [second.id, first.id]);
  expect(photos!.map((photo) => photo.id)).toEqual([second.id, first.id]);
  expect(photos!.map((photo) => photo.position)).toEqual([1, 2]);
});

test("reorderItemPhotos: a list that is not exactly the item's photos is a validation error", async () => {
  const item = await seedCatalogedItem();
  const photo = await prisma.photo.findFirst({ where: { itemId: item.id } });
  await expect(reorderItemPhotos(WRITER, item.id, [])).rejects.toThrow(ValidationError);
  await expect(reorderItemPhotos(WRITER, item.id, [photo!.id, "stray-id"])).rejects.toThrow(ValidationError);
  expect(await reorderItemPhotos(WRITER, "no-such-item", [])).toBeNull();
});
