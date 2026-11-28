// ---------------------------------------------------------------------------
// Phase 5.5 (Owner, 2026-11-28): the PUBLIC showcase's derived URLs carry a
// diagonal site-URL watermark (bottom-left → top-right, 30% opacity) — anti
// photo-theft for the family's unique pieces. The watermark lives in the
// derived URL only: originals, listing kits, ZIP downloads and backups stay
// clean, because marketplaces refuse watermarked listing photos and the
// family's transfers must be pristine.
// ---------------------------------------------------------------------------

import { beforeEach, expect, test, vi } from "vitest";
import { watermarkedImageUrl, watermarkLayer } from "./cloudinary";

beforeEach(() => {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
});

test("the watermark layer is white with a dark outline, rotated and 40% opaque", () => {
  const layer = watermarkLayer(600);
  expect(layer).toBe(
    "l_text:Arial_30_bold:antiques-nine.vercel.app,co_white,bo_2px_solid_rgb:00000099,o_40,a_-30/fl_layer_apply"
  );
});

test("the watermark font scales with the variant edge", () => {
  expect(watermarkLayer(1200)).toContain("Arial_60_bold");
  expect(watermarkLayer(600)).toContain("Arial_30_bold");
});

test("public item URLs carry the watermark; the shape stays a plain derived URL", () => {
  const url = watermarkedImageUrl(
    { publicId: "antiques/items/pic-1", format: "jpg" },
    600
  );
  expect(url).toBe(
    "https://res.cloudinary.com/test-cloud/image/upload/f_auto,q_auto,c_limit,w_600,h_600/l_text:Arial_30_bold:antiques-nine.vercel.app,co_white,bo_2px_solid_rgb:00000099,o_40,a_-30/fl_layer_apply/antiques/items/pic-1.jpg"
  );
});

test("watermarkedImageUrl returns null without storage credentials", () => {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "");
  expect(
    watermarkedImageUrl({ publicId: "antiques/items/pic-1", format: "jpg" }, 600)
  ).toBeNull();
});
