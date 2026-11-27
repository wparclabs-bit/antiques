import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signIn } from "@/lib/auth/actions";
import {
  destroyOrphans,
  scanOrphans,
} from "./reconcile";
import {
  destroyOrphanPhotosAction,
  scanOrphanPhotosAction,
  type OrphanScanState,
} from "./actions";

const ORPHAN_DESTROY_IDLE_STATE = {
  error: null,
  message: null,
  destroyed: null,
  failed: null,
};
import { cookieStore } from "@/test/browser-transport";

// Phase 5 step 4 (.scratch/phase-5/issues/04): the orphan scan compares
// Cloudinary's folders (stubbed here — the Admin API listing is the same
// HTTP hop the photo suites stub) against what the database accounts for.
// Destruction is a separate human-confirmed action: typed-count guard,
// DB-known files are never destroyed even if the form lied, one audit row
// per destroyed file.

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "User", "Session", "Item", "Photo", "ShowcaseSetting", "AuditEvent" CASCADE`
  );
  cookieStore.clear();
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
});

type ListingResponse = { resources: { public_id: string; format: string; bytes: number; created_at: string }[] };

async function seedOwnerAndSignIn() {
  const owner = await prisma.user.create({
    data: {
      email: "reconcile@test.local",
      name: "Reconcile Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
  await expect(
    signIn({ error: null }, form({ email: owner.email, password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);
  return owner;
}

function stubListing(folderResponse: Record<string, ListingResponse>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const prefix = url.searchParams.get("prefix") ?? "";
      return new Response(JSON.stringify(folderResponse[prefix] ?? { resources: [] }), {
        status: 200,
      });
    })
  );
}

async function seedKnownRows() {
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "reconcile@test.local" } });
  const item = await prisma.item.create({
    data: {
      name: "Scan Piece",
      category: "FURNITURE",
      state: "CATALOGED",
      attributes: { material: "Teak" },
    },
  });
  await prisma.item.update({
    where: { id: item.id },
    data: { skbcbScanPublicId: "antiques/certificates/scan-1", skbcbScanFormat: "jpg" },
  });
  await prisma.photo.create({
    data: {
      itemId: item.id,
      publicId: "antiques/items/known-1",
      format: "jpg",
      width: 100,
      height: 100,
      position: 1,
    },
  });
  await prisma.showcaseSetting.create({
    data: { id: "main", collectionName: "Our Indonesian Antiques", heroImagePublicId: "antiques/showcase/hero" },
  });
  return owner;
}

test("the scan reports storage files the database does not know", async () => {
  await seedOwnerAndSignIn();
  await seedKnownRows();
  stubListing({
    "antiques/items": {
      resources: [
        { public_id: "antiques/items/known-1", format: "jpg", bytes: 10, created_at: "2026-01-01T00:00:00Z" },
        { public_id: "antiques/items/orphan-1", format: "jpg", bytes: 20, created_at: "2026-01-02T00:00:00Z" },
        { public_id: "antiques/items/orphan-2", format: "png", bytes: 30, created_at: "2026-01-03T00:00:00Z" },
      ],
    },
    "antiques/showcase": {
      resources: [
        { public_id: "antiques/showcase/hero", format: "webp", bytes: 5, created_at: "2026-01-01T00:00:00Z" },
        { public_id: "antiques/showcase/orphan-hero", format: "webp", bytes: 5, created_at: "2026-01-02T00:00:00Z" },
      ],
    },
    "antiques/certificates": {
      resources: [
        { public_id: "antiques/certificates/scan-1", format: "jpg", bytes: 7, created_at: "2026-01-01T00:00:00Z" },
      ],
    },
  });

  const scan = await scanOrphans();
  expect(scan.orphans.map((o) => o.publicId).sort()).toEqual([
    "antiques/items/orphan-1",
    "antiques/items/orphan-2",
    "antiques/showcase/orphan-hero",
  ]);
  expect(scan.missingFromStorage).toEqual([]);
  vi.unstubAllGlobals();
});

test("a database row whose file is gone is reported missing, not orphaned", async () => {
  await seedOwnerAndSignIn();
  await seedKnownRows();
  stubListing({
    "antiques/items": { resources: [] },
    "antiques/showcase": { resources: [] },
    "antiques/certificates": { resources: [] },
  });

  const scan = await scanOrphans();
  expect(scan.orphans).toEqual([]);
  expect(scan.missingFromStorage.sort()).toEqual([
    "antiques/certificates/scan-1",
    "antiques/items/known-1",
    "antiques/showcase/hero",
  ]);
  vi.unstubAllGlobals();
});

test("destroyOrphans destroys the unknown files, skips DB-known ids, audits each", async () => {
  await seedOwnerAndSignIn();
  const owner = await seedKnownRows();
  const destroyed: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body as FormData;
      destroyed.push(String(body.get("public_id")));
      return new Response(JSON.stringify({ result: "ok" }), { status: 200 });
    })
  );

  const verdict = await destroyOrphans(owner.id, [
    "antiques/items/orphan-1",
    "antiques/items/known-1", // the form must never talk this file into deletion
  ]);
  expect(verdict.destroyed).toEqual(["antiques/items/orphan-1"]);
  expect(verdict.failed).toEqual([]);
  expect(destroyed).toEqual(["antiques/items/orphan-1"]);
  const audits = await prisma.auditEvent.findMany({
    where: { action: "photos.orphan.destroy" },
  });
  expect(audits).toHaveLength(1);
  expect(audits[0].actorType).toBe("USER");
  expect(audits[0].actorId).toBe(owner.id);
  vi.unstubAllGlobals();
});

test("the actions gate on the session and the typed count", async () => {
  const state: OrphanScanState = { error: null, report: null };

  // No session → refused.
  await expect(scanOrphanPhotosAction(state, form({}))).rejects.toThrow();

  await seedOwnerAndSignIn();
  stubListing({
    "antiques/items": {
      resources: [
        { public_id: "antiques/items/orphan-1", format: "jpg", bytes: 20, created_at: "2026-01-02T00:00:00Z" },
      ],
    },
    "antiques/showcase": { resources: [] },
    "antiques/certificates": { resources: [] },
  });

  const scanned = await scanOrphanPhotosAction(state, form({}));
  expect(scanned.report?.orphans).toHaveLength(1);

  // Typed count mismatch → refused before anything is destroyed.
  const ids = JSON.stringify(scanned.report!.orphans.map((o) => o.publicId));
  const mismatch = await destroyOrphanPhotosAction(
    ORPHAN_DESTROY_IDLE_STATE,
    form({ ids, count: "99" })
  );
  expect(mismatch.error).toMatch(/exact number/);
  expect(mismatch.destroyed).toBeNull();

  // The right count destroys and reports.
  const done = await destroyOrphanPhotosAction(
    ORPHAN_DESTROY_IDLE_STATE,
    form({ ids, count: "1" })
  );
  expect(done.error).toBeNull();
  expect(done.destroyed).toEqual(["antiques/items/orphan-1"]);
  vi.unstubAllGlobals();
});
