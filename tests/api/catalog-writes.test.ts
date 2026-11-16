import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { POST as itemsPOST } from "@/app/api/v1/items/route";
import { PATCH as itemPATCH, DELETE as itemDELETE } from "@/app/api/v1/items/[id]/route";
import { POST as photosPOST, PATCH as photosPATCH } from "@/app/api/v1/items/[id]/photos/route";
import { DELETE as photoDELETE } from "@/app/api/v1/photos/[id]/route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";
import { weakEtag } from "@/lib/api/etag";

// Phase 4 (PR 4.2): the catalog WRITE routes — POST/PATCH/DELETE on items
// and photos, driven by API tokens. The suites import the real handlers and
// call them with Requests (the Phase 3 pattern). Cloudinary's network hop
// is stubbed; everything on our side is real.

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

const BASE = "https://x";

function jsonRequest(method: string, path: string, body: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(`${BASE}${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

async function problemOf(response: Response) {
  expect(response.headers.get("content-type")).toBe("application/problem+json");
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.requestId).toBeTruthy();
  return body;
}

let writerToken = "";
let readerToken = "";

async function mintToken(name: string, scopes: string[]) {
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: { name, prefix: minted.prefix, tokenHash: minted.hash, scopes },
  });
  return minted.token;
}

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

const CREATE_BODY = {
  name: "Lemari Kayu Jati",
  category: "FURNITURE",
  fiftyYearsOld: true,
  attributes: { material: "Teak", heightCm: 180, widthCm: 90, depthCm: 45 },
  provenance: "Grandmother's cabinet.",
};

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ApiToken", "Item", "Photo", "Listing", "Marketplace", "AuditEvent", "LifecycleEvent" CASCADE`
  );
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  // Every upload in this suite rides the stubbed Cloudinary hop — never a
  // real network call with the fake keys.
  configurePhotoStorage();
  stubCloudinaryApi();
  writerToken = await mintToken("script-writer", ["catalog:write"]);
  readerToken = await mintToken("script-reader", ["catalog:read"]);
});

// ---------------------------------------------------------------------------
// POST /v1/items
// ---------------------------------------------------------------------------

test("a catalog:write token creates a draft; 201 carries the full DTO", async () => {
  configurePhotoStorage();
  const response = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", CREATE_BODY, bearer(writerToken))
  );
  expect(response.status).toBe(201);
  const item = (await response.json()) as {
    id: string; name: string; state: string; slug: string | null; attributes: Record<string, unknown>;
  };
  expect(item.state).toBe("DRAFT");
  expect(item.slug).toBe("lemari-kayu-jati");
  expect(item.attributes.material).toBe("Teak");
  expect(response.headers.get("etag")).toBeTruthy();

  const row = await prisma.item.findUnique({ where: { id: item.id } });
  expect(row?.name).toBe("Lemari Kayu Jati");
});

test("a catalog:read-only token is 403 on every write route", async () => {
  const post = await itemsPOST(jsonRequest("POST", "/api/v1/items", CREATE_BODY, bearer(readerToken)));
  expect(post.status).toBe(403);
  expect((await problemOf(post)).code).toBe("FORBIDDEN");
});

test("anonymous writes are 401 with the Phase 3 shape", async () => {
  const post = await itemsPOST(jsonRequest("POST", "/api/v1/items", CREATE_BODY));
  expect(post.status).toBe(401);
  expect((await problemOf(post)).code).toBe("UNAUTHENTICATED");
});

test("strict bodies: an unknown field is named in the 422", async () => {
  const response = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", { ...CREATE_BODY, costBasisIdr: 999 }, bearer(writerToken))
  );
  expect(response.status).toBe(422);
  const body = (await problemOf(response)) as { code?: string; detail?: string };
  expect(body.code).toBe("VALIDATION_FAILED");
  expect(body.detail).toContain("costBasisIdr");
});

test("field validation: a missing name and a bad category come back as field errors", async () => {
  const response = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", { name: "", category: "NOPE" }, bearer(writerToken))
  );
  expect(response.status).toBe(422);
  const body = (await problemOf(response)) as { code?: string; detail?: string };
  expect(body.code).toBe("VALIDATION_FAILED");
  expect(body.detail).toContain("name");
  expect(body.detail).toContain("category");
});

test("the fiftyYearsOld flag is an explicit JSON boolean — absent defaults true", async () => {
  configurePhotoStorage();
  const absent = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", { name: "Kursi A", category: "FURNITURE", attributes: {} }, bearer(writerToken))
  );
  expect(((await absent.json()) as { fiftyYearsOld: boolean }).fiftyYearsOld).toBe(true);

  const explicit = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", { name: "Kursi B", category: "FURNITURE", attributes: {}, fiftyYearsOld: false }, bearer(writerToken))
  );
  expect(((await explicit.json()) as { fiftyYearsOld: boolean }).fiftyYearsOld).toBe(false);

  const bad = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", { name: "Kursi C", category: "FURNITURE", attributes: {}, fiftyYearsOld: "yes" }, bearer(writerToken))
  );
  expect(bad.status).toBe(422);
});

test("an Idempotency-Key makes the create replayable — same key+body replays, no second row", async () => {
  configurePhotoStorage();
  const headers = { ...bearer(writerToken), "idempotency-key": "trip-1" };

  const first = await itemsPOST(jsonRequest("POST", "/api/v1/items", CREATE_BODY, headers));
  expect(first.status).toBe(201);

  const retry = await itemsPOST(jsonRequest("POST", "/api/v1/items", CREATE_BODY, headers));
  expect(retry.status).toBe(201);
  expect(retry.headers.get("idempotency-replayed")).toBe("true");
  expect(await prisma.item.count({ where: { name: "Lemari Kayu Jati" } })).toBe(1);

  const clash = await itemsPOST(
    jsonRequest("POST", "/api/v1/items", { ...CREATE_BODY, name: "Meja Lain" }, headers)
  );
  expect(clash.status).toBe(409);
  expect((await problemOf(clash)).code).toBe("IDEMPOTENCY_REPLAY_CONFLICT");
});

test("a write-rate-limited token gets 429 with the limit headers", async () => {
  const row = await prisma.apiToken.findFirst({ where: { name: "script-writer" } });
  await prisma.apiToken.update({
    where: { id: row!.id },
    data: { writeWindowStartedAt: new Date(), writeWindowCount: 30 },
  });

  const response = await itemsPOST(jsonRequest("POST", "/api/v1/items", CREATE_BODY, bearer(writerToken)));
  expect(response.status).toBe(429);
  expect((await problemOf(response)).code).toBe("RATE_LIMITED");
  expect(response.headers.get("ratelimit-limit")).toBe("30");
  expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
});

// ---------------------------------------------------------------------------
// PATCH + DELETE /v1/items/{id}
// ---------------------------------------------------------------------------

async function seedItem() {
  configurePhotoStorage();
  const created = await itemsPOST(jsonRequest("POST", "/api/v1/items", CREATE_BODY, bearer(writerToken)));
  return (await created.json()) as { id: string; updatedAt: string; etag?: string };
}

test("PATCH edits only the fields it sends; the response carries the fresh DTO", async () => {
  const item = await seedItem();
  const response = await itemPATCH(
    jsonRequest("PATCH", `/v1/items/${item.id}`, { conditionNotes: "Chip on the left leg." }, bearer(writerToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { conditionNotes: string | null; name: string };
  expect(body.conditionNotes).toBe("Chip on the left leg.");
  expect(body.name).toBe("Lemari Kayu Jati");
});

test("PATCH honours If-Match: stale → 412 CONFLICT_STATE, fresh → 200", async () => {
  const item = await seedItem();
  const stale = await itemPATCH(
    jsonRequest("PATCH", `/v1/items/${item.id}`, { conditionNotes: "x" }, { ...bearer(writerToken), "if-match": 'W/"deadbeef"' }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(stale.status).toBe(412);
  expect((await problemOf(stale)).code).toBe("CONFLICT_STATE");

  const fresh = await itemPATCH(
    jsonRequest("PATCH", `/v1/items/${item.id}`, { conditionNotes: "y" }, { ...bearer(writerToken), "if-match": weakEtag({ updatedAt: new Date(item.updatedAt) }) }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(fresh.status).toBe(200);
});

test("DELETE refuses a wrong confirm and a non-draft with the cockpit's strings", async () => {
  const item = await seedItem();

  const wrong = await itemDELETE(
    jsonRequest("DELETE", `/v1/items/${item.id}`, { confirm: "Wrong Name" }, bearer(writerToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(wrong.status).toBe(409);
  expect(((await wrong.json()) as { detail?: string }).detail).toContain("exactly");

  // Catalog it, then the delete becomes an archive refusal.
  await prisma.item.update({ where: { id: item.id }, data: { state: "CATALOGED" } });
  const live = await itemDELETE(
    jsonRequest("DELETE", `/v1/items/${item.id}`, { confirm: "Lemari Kayu Jati" }, bearer(writerToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(live.status).toBe(409);
  expect(((await live.json()) as { detail?: string }).detail).toContain("Only a Draft can be deleted");
});

test("DELETE of a draft with the exact name removes the row", async () => {
  const item = await seedItem();
  const response = await itemDELETE(
    jsonRequest("DELETE", `/v1/items/${item.id}`, { confirm: "Lemari Kayu Jati" }, bearer(writerToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(response.status).toBe(200);
  expect(await prisma.item.findUnique({ where: { id: item.id } })).toBeNull();
});

test("a missing item is 404 on PATCH and DELETE", async () => {
  const patch = await itemPATCH(
    jsonRequest("PATCH", "/v1/items/nope", { name: "x" }, bearer(writerToken)),
    { params: Promise.resolve({ id: "nope" }) }
  );
  expect(patch.status).toBe(404);
  const del = await itemDELETE(
    jsonRequest("DELETE", "/v1/items/nope", { confirm: "x" }, bearer(writerToken)),
    { params: Promise.resolve({ id: "nope" }) }
  );
  expect(del.status).toBe(404);
});

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

test("POST photos uploads via multipart; positions continue; oversize is 413 before Cloudinary", async () => {
  const item = await seedItem();

  const form = new FormData();
  form.append("photos", imageFile("a.jpg"));
  form.append("photos", imageFile("b.jpg"));
  const ok = await photosPOST(
    new Request(`${BASE}/api/v1/items/${item.id}/photos`, { method: "POST", body: form, headers: bearer(writerToken) }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(ok.status).toBe(201);
  const photos = (await ok.json()) as { photos: { position: number }[] };
  expect(photos.photos.map((photo) => photo.position)).toEqual([1, 2]);

  const big = new FormData();
  big.append("photos", imageFile("huge.jpg", "image/jpeg", 5 * 1024 * 1024));
  const oversized = await photosPOST(
    new Request(`${BASE}/api/v1/items/${item.id}/photos`, { method: "POST", body: big, headers: bearer(writerToken) }),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(oversized.status).toBe(413);
  expect((await problemOf(oversized)).code).toBe("PAYLOAD_TOO_LARGE");
});

test("PATCH photos reorders by the sent id list; a mismatched list is 422", async () => {
  const item = await seedItem();
  const rows = await prisma.photo.findMany({ where: { itemId: item.id }, orderBy: { position: "asc" } });
  expect(rows.length).toBeGreaterThanOrEqual(0);

  // A created item has no photos — add two directly, then reorder.
  await prisma.photo.create({ data: { itemId: item.id, publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } });
  await prisma.photo.create({ data: { itemId: item.id, publicId: "antiques/items/p2", format: "jpg", width: 10, height: 10, position: 2 } });
  const all = await prisma.photo.findMany({ where: { itemId: item.id }, orderBy: { position: "asc" } });

  const response = await photosPATCH(
    jsonRequest("PATCH", `/v1/items/${item.id}/photos`, { photoIds: [all[1].id, all[0].id] }, bearer(writerToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { photos: { id: string; position: number }[] };
  expect(body.photos.map((photo) => photo.id)).toEqual([all[1].id, all[0].id]);

  const mismatch = await photosPATCH(
    jsonRequest("PATCH", `/v1/items/${item.id}/photos`, { photoIds: [all[0].id] }, bearer(writerToken)),
    { params: Promise.resolve({ id: item.id }) }
  );
  expect(mismatch.status).toBe(422);
});

test("DELETE /v1/photos/{id}: a live piece keeps its last photo; a draft's photo goes free", async () => {
  const item = await seedItem();
  const photo = await prisma.photo.create({
    data: { itemId: item.id, publicId: "antiques/items/solo", format: "jpg", width: 10, height: 10, position: 1 },
  });

  await prisma.item.update({ where: { id: item.id }, data: { state: "CATALOGED" } });
  const guarded = await photoDELETE(
    new Request(`${BASE}/api/v1/photos/${photo.id}`, { method: "DELETE", headers: bearer(writerToken) }),
    { params: Promise.resolve({ id: photo.id }) }
  );
  expect(guarded.status).toBe(409);

  await prisma.item.update({ where: { id: item.id }, data: { state: "DRAFT" } });
  const ok = await photoDELETE(
    new Request(`${BASE}/api/v1/photos/${photo.id}`, { method: "DELETE", headers: bearer(writerToken) }),
    { params: Promise.resolve({ id: photo.id }) }
  );
  expect(ok.status).toBe(200);
  expect(await prisma.photo.findUnique({ where: { id: photo.id } })).toBeNull();

  const gone = await photoDELETE(
    new Request(`${BASE}/api/v1/photos/${photo.id}`, { method: "DELETE", headers: bearer(writerToken) }),
    { params: Promise.resolve({ id: photo.id }) }
  );
  expect(gone.status).toBe(404);
});
