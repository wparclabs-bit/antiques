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
