import { expect, test } from "vitest";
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
