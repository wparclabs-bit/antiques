import { expect, test, vi } from "vitest";
import { photoUploadProblem } from "./cloudinary";

// Pure suite: the server-side re-check of the browser's file picker. Batch C
// closes the SVG hole — an image/svg+xml file passed the old image/ prefix
// check, and SVGs can carry scripts.

test("an SVG file is refused with the format message, not the generic one", () => {
  const svg = new File([new TextEncoder().encode("<svg/>")], "logo.svg", {
    type: "image/svg+xml",
  });
  expect(photoUploadProblem([svg])).toBe(
    `"logo.svg" is not a supported image format.`
  );
});

test("a normal photo passes the pre-upload checks", () => {
  const png = new File([new Uint8Array([137, 80, 78, 71])], "photo.png", {
    type: "image/png",
  });
  expect(photoUploadProblem([png])).toBeNull();
});

test("an oversized photo is still refused", () => {
  const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.png", {
    type: "image/png",
  });
  expect(photoUploadProblem([big])).toBe(`"big.png" is larger than 10 MB.`);
});

// ---------------------------------------------------------------------------
// Batch E: fetchPhotoBytes refuses an absurd content-length instead of
// buffering it — the zip builders skip nulls and note the missing photo.
// ---------------------------------------------------------------------------

import { fetchPhotoBytes, MAX_PHOTO_BYTES } from "./cloudinary";

test("fetchPhotoBytes: content-length above the cap returns null", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response("too big to buffer", {
        status: 200,
        headers: { "content-length": String(MAX_PHOTO_BYTES + 1) },
      })
    )
  );
  expect(await fetchPhotoBytes("https://example.com/big.jpg")).toBeNull();
  vi.unstubAllGlobals();
});

test("fetchPhotoBytes: content-length under the cap returns the bytes", async () => {
  const payload = new Uint8Array([1, 2, 3, 4]);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(payload, {
        status: 200,
        headers: { "content-length": String(payload.byteLength) },
      })
    )
  );
  const bytes = await fetchPhotoBytes("https://example.com/ok.jpg");
  expect(bytes).toBeInstanceOf(Buffer);
  expect(bytes?.byteLength).toBe(4);
  vi.unstubAllGlobals();
});

test("fetchPhotoBytes: a missing content-length still downloads (length unknown)", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array([9, 9]), { status: 200 }))
  );
  const bytes = await fetchPhotoBytes("https://example.com/no-length.jpg");
  expect(bytes?.byteLength).toBe(2);
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Phase 2 PR 9: the orphan diff is pure — DB rows vs storage listing, both
// directions, never destructive (deletion is a separate human-approved step
// that does not exist yet).
// ---------------------------------------------------------------------------

import { buildOrphanReport } from "./cloudinary";

test("buildOrphanReport reports both directions", () => {
  const report = buildOrphanReport(
    ["antiques/items/a", "antiques/items/b", "antiques/items/lost"],
    ["antiques/items/a", "antiques/items/b", "antiques/items/orphan"]
  );
  expect(report.missingFromStorage).toEqual(["antiques/items/lost"]);
  expect(report.unreferenced).toEqual(["antiques/items/orphan"]);
});

test("buildOrphanReport: empty storage means every row is missing, none unreferenced", () => {
  const report = buildOrphanReport(["antiques/items/a"], []);
  expect(report.missingFromStorage).toEqual(["antiques/items/a"]);
  expect(report.unreferenced).toEqual([]);
});

test("buildOrphanReport: identical sets report nothing", () => {
  const report = buildOrphanReport(["x", "y"], ["x", "y"]);
  expect(report.missingFromStorage).toEqual([]);
  expect(report.unreferenced).toEqual([]);
});

// ---------------------------------------------------------------------------
// Phase 5 step 1: the certificate scans move to signed delivery. The scans
// live in a restricted Cloudinary folder, so their URLs must carry the
// s--signature-- segment (SHA-1 of `<transformation>/<publicId>.<format>`
// plus the API secret, first 8 URL-safe base64 chars — Cloudinary's
// documented delivery-signature algorithm) — without it, anyone holding the
// publicId could read a compliance document. .scratch/phase-5/issues/01.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";
import { originalDownloadUrl, signedCertificateUrl } from "./cloudinary";

const SCAN = { publicId: "antiques/certificates/scan-1", format: "jpg" };

function stubCloudinaryEnv() {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
}

test("signedCertificateUrl carries the s-- signature segment on the original (no transformations)", () => {
  stubCloudinaryEnv();
  const url = signedCertificateUrl(SCAN);
  expect(url).toMatch(
    /^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/upload\/s--[A-Za-z0-9_-]{8}--\/antiques\/certificates\/scan-1\.jpg$/
  );
  vi.unstubAllEnvs();
});

test("signedCertificateUrl's signature matches Cloudinary's documented algorithm", () => {
  stubCloudinaryEnv();
  const url = signedCertificateUrl(SCAN)!;
  const toSign = `${SCAN.publicId}.${SCAN.format}`;
  const expected = createHash("sha1")
    .update(toSign + "test-secret")
    .digest("base64url")
    .slice(0, 8);
  expect(url).toContain(`/s--${expected}--/`);
  vi.unstubAllEnvs();
});

test("signedCertificateUrl returns null without storage credentials", () => {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "");
  expect(signedCertificateUrl(SCAN)).toBeNull();
  vi.unstubAllEnvs();
});

// The backup command downloads originals — certificate scans are restricted,
// so their download URLs must carry the signature too (empty transformation:
// the signed URL's hash covers just `<publicId>.<format>` + secret).
test("originalDownloadUrl signs certificate originals and leaves family photos bare", () => {
  stubCloudinaryEnv();
  const scanUrl = originalDownloadUrl(SCAN);
  expect(scanUrl).toMatch(
    /^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/upload\/s--[A-Za-z0-9_-]{8}--\/antiques\/certificates\/scan-1\.jpg$/
  );
  const toSign = `${SCAN.publicId}.${SCAN.format}`;
  const expected = createHash("sha1")
    .update(toSign + "test-secret")
    .digest("base64url")
    .slice(0, 8);
  expect(scanUrl).toContain(`/s--${expected}--/`);

  const photoUrl = originalDownloadUrl({ publicId: "antiques/items/pic-1", format: "jpg" });
  expect(photoUrl).toBe(
    "https://res.cloudinary.com/test-cloud/image/upload/antiques/items/pic-1.jpg"
  );
  vi.unstubAllEnvs();
});
