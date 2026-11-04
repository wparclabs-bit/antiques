import { beforeEach, expect, test, vi } from "vitest";

// ---------------------------------------------------------------------------
// Showcase settings seam tests (ticket 02). Same shape as the auth suite:
// the only mocks are Next's transport; password hashing, the actions, and
// the database are real. Cloudinary's upload hop is stubbed where a test
// swaps the hero image.
// ---------------------------------------------------------------------------

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signIn } from "@/lib/auth/actions";
import { updateShowcaseHero, updateShowcaseSettings } from "./actions";
import { getShowcaseSettings, taglineFor, whatsappEnquireUrl } from "./settings";
import { cookieStore } from "@/test/browser-transport";

function form(fields: Record<string, string | File>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

async function signInAs(email: string, password: string) {
  await expect(
    signIn({ error: null }, form({ email, password }))
  ).rejects.toThrow(/NEXT_REDIRECT/);
}

async function createOwner() {
  await prisma.user.create({
    data: {
      email: "owner@test.local",
      name: "Test Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "User", "Session", "ShowcaseSetting" CASCADE`
  );
  cookieStore.clear();
});

test("reading the settings returns the defaults without creating a row", async () => {
  const settings = await getShowcaseSettings();
  expect(settings.collectionName).toBe("Our Indonesian Antiques");
  // An unset tagline fabricates nothing (spec, issue 02: "no tagline" when
  // unset) — the fallback default was a parked deviation, removed 2026-11-05.
  expect(settings.tagline).toBeNull();
  expect(settings.whatsappNumber).toBeNull();
  expect(settings.heroUrl).toBeNull();
  // The cached read is a pure read — no row appears until the family saves.
  expect(
    await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "ShowcaseSetting"`)
  ).toEqual([{ n: 0 }]);
});

test("an unset tagline shows nothing to visitors in either language", async () => {
  const settings = await getShowcaseSettings();
  expect(taglineFor("en", settings)).toBeNull();
  expect(taglineFor("id", settings)).toBeNull();
});

test("a saved tagline still shows in both languages", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  await updateShowcaseSettings({ error: null }, form({
    collectionName: "Our Indonesian Antiques",
    tagline: "Pieces that tell a story.",
    taglineAlt: "Karya yang bercerita.",
  }));

  const settings = await getShowcaseSettings();
  expect(settings.tagline).toBe("Pieces that tell a story.");
  expect(taglineFor("en", settings)).toBe("Pieces that tell a story.");
  expect(taglineFor("id", settings)).toBe("Karya yang bercerita.");
});

test("an Indonesian-only tagline shows to ID visitors and nothing to EN visitors", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  await updateShowcaseSettings({ error: null }, form({
    collectionName: "Our Indonesian Antiques",
    taglineAlt: "Karya yang bercerita.",
  }));

  const settings = await getShowcaseSettings();
  expect(settings.tagline).toBeNull();
  expect(taglineFor("en", settings)).toBeNull();
  expect(taglineFor("id", settings)).toBe("Karya yang bercerita.");
});

test("the Owner updates both languages of the name and tagline", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await updateShowcaseSettings({ error: null }, form({
    collectionName: "Our Indonesian Antiques",
    collectionNameAlt: "Antik Keluarga Kami",
    tagline: "Pieces that tell a story.",
    taglineAlt: "Karya yang bercerita.",
    whatsappNumber: "+62 812 3456 7890",
  }));
  expect(result.error).toBeNull();

  const settings = await getShowcaseSettings();
  expect(settings.collectionName).toBe("Our Indonesian Antiques");
  expect(settings.collectionNameAlt).toBe("Antik Keluarga Kami");
  expect(settings.taglineAlt).toBe("Karya yang bercerita.");
  expect(settings.whatsappNumber).toBe("6281234567890");
});

test("an invalid WhatsApp number is refused and nothing is saved", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await updateShowcaseSettings({ error: null }, form({
    collectionName: "Our Indonesian Antiques",
    whatsappNumber: "call me maybe",
  }));
  expect(result.error).toMatch(/WhatsApp number/);

  const settings = await getShowcaseSettings();
  expect(settings.whatsappNumber).toBeNull();
});

test("an empty WhatsApp number clears the stored one", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  await updateShowcaseSettings({ error: null }, form({
    collectionName: "Our Indonesian Antiques",
    whatsappNumber: "+6281234567890",
  }));
  await updateShowcaseSettings({ error: null }, form({
    collectionName: "Our Indonesian Antiques",
    whatsappNumber: "",
  }));

  const settings = await getShowcaseSettings();
  expect(settings.whatsappNumber).toBeNull();
});

test("a blank collection name is refused", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await updateShowcaseSettings({ error: null }, form({
    collectionName: "   ",
  }));
  expect(result.error).toMatch(/collection name/);
});

test("the hero image is stored and its URL derives from Cloudinary", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  // Uploads succeed with a realistic Cloudinary payload.
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-secret");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        public_id: "antiques/showcase/hero-test",
        format: "jpg",
        width: 1216,
        height: 832,
      })
    )
  );

  const result = await updateShowcaseHero({ error: null }, form({
    hero: new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "hero.jpg", {
      type: "image/jpeg",
    }),
  }));
  expect(result.error).toBeNull();

  const settings = await getShowcaseSettings();
  expect(settings.heroUrl).toContain("res.cloudinary.com");
  expect(settings.heroUrl).toContain("antiques/showcase");
});

test("hero upload without a file is refused", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await updateShowcaseHero({ error: null }, form({}));
  expect(result.error).toMatch(/Choose an image/);
});

test("whatsappEnquireUrl strips to digits and returns null without a number", () => {
  expect(whatsappEnquireUrl("+62 812-3456-7890", "Hi there")).toBe(
    "https://wa.me/6281234567890?text=Hi%20there"
  );
  expect(whatsappEnquireUrl(null, "Hi")).toBeNull();
  expect(whatsappEnquireUrl("123", "Hi")).toBeNull();
});

test("signed-out visitors cannot change the Showcase settings", async () => {
  await expect(
    updateShowcaseSettings({ error: null }, form({ collectionName: "X" }))
  ).rejects.toThrow(/signed in/i);
});
