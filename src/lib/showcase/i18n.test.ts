import { beforeEach, expect, test, vi } from "vitest";

// ---------------------------------------------------------------------------
// Showcase message builders (data-out ticket 02). Pure-module tests: the
// request wording on the public piece page, the family share message behind
// the cockpit Share button, and the two WhatsApp deep-link builders. Only
// Next.js runtime transport is mocked (settings.ts reads it at import).
// ---------------------------------------------------------------------------

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { enquireMessage, shareMessage } from "@/lib/showcase/i18n";
import { whatsappEnquireUrl, whatsappShareUrl } from "@/lib/showcase/settings";

const PIECE_URL = "https://antiques-nine.vercel.app/piece/bingkai-ukir";

beforeEach(() => {
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
});

test("the public request message names the piece and links its page (EN and ID)", () => {
  expect(enquireMessage("en", "Bingkai Ukir", PIECE_URL)).toBe(
    `Hello! I would like to request this piece: "Bingkai Ukir" ${PIECE_URL}`
  );
  expect(enquireMessage("id", "Bingkai Ukir", PIECE_URL)).toBe(
    `Halo! Saya ingin menanyakan barang ini: "Bingkai Ukir" ${PIECE_URL}`
  );
});

test("the family share message carries name, first story line, and link", () => {
  expect(shareMessage("id", "Bingkai Ukir", "Dari rumah nenek di Bandung.", PIECE_URL)).toBe(
    `Menurutmu bagaimana "Bingkai Ukir"? Dari rumah nenek di Bandung. ${PIECE_URL}`
  );
  expect(shareMessage("en", "Bingkai Ukir", "From grandmother's house.", PIECE_URL)).toBe(
    `What do you think of "Bingkai Ukir"? From grandmother's house. ${PIECE_URL}`
  );
});

test("the family share message reads cleanly when the piece has no story yet", () => {
  expect(shareMessage("id", "Bingkai Ukir", null, PIECE_URL)).toBe(
    `Menurutmu bagaimana "Bingkai Ukir"? ${PIECE_URL}`
  );
});

test("the share link carries the text and no phone number", () => {
  const url = whatsappShareUrl(`Menurutmu bagaimana "Bingkai Ukir"? ${PIECE_URL}`);
  expect(url.startsWith("https://wa.me/?text=")).toBe(true);
  // No number means WhatsApp's own chat picker decides the recipient.
  expect(url).not.toMatch(/wa\.me\/\d+/);
  const text = decodeURIComponent(url.split("text=")[1]!);
  expect(text).toContain("Bingkai Ukir");
  expect(text).toContain(PIECE_URL);
});

test("the enquire link still needs a stored number; the share link never does", () => {
  expect(whatsappEnquireUrl(null, "any message")).toBeNull();
  expect(whatsappShareUrl("any message")).toContain("wa.me");
});
