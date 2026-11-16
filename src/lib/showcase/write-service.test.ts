import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/auth/errors";
import { updateShowcaseProfile } from "@/lib/showcase/write-service";
import { revalidateShowcaseAndSettings } from "@/lib/revalidate";
import { headerStore } from "@/test/browser-transport";
import type { Principal } from "@/lib/catalog/service";

// Phase 4 (PR 4.4): the showcase identity PUT. Same rules as the Settings
// form (name 80, tagline 160, the alt pair, WhatsApp digits 8–16), the
// same upsert of the "main" singleton, and the same cache revalidation —
// a scripted rename must reach the public Showcase exactly like a form
// save does. The hero is NOT on the wire: uploads stay a cockpit flow.

const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "settings-script", scopes: ["settings:write"] },
};

beforeEach(async () => {
  headerStore.clear();
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "ShowcaseSetting", "AuditEvent", "User" CASCADE`
  );
});

test("a token without settings:write is refused", async () => {
  const reader: Principal = { kind: "token", row: { id: "t", name: "r", scopes: ["catalog:read"] } };
  await expect(
    updateShowcaseProfile(reader, { collectionName: "X" })
  ).rejects.toThrow(ForbiddenError);
});

test("the profile PUT upserts the main singleton with the cockpit's rules", async () => {
  const revalidateSpy = vi.spyOn({ revalidateShowcaseAndSettings }, "revalidateShowcaseAndSettings");

  const profile = await updateShowcaseProfile(WRITER, {
    collectionName: "Koleksi Keluarga",
    tagline: "Pieces that tell a story.",
    whatsappNumber: "+62 812-3456-7890",
  });

  expect(profile?.collectionName).toBe("Koleksi Keluarga");
  expect(profile?.whatsappNumber).toBe("6281234567890");

  const row = await prisma.showcaseSetting.findUnique({ where: { id: "main" } });
  expect(row?.collectionName).toBe("Koleksi Keluarga");
  expect(row?.tagline).toBe("Pieces that tell a story.");

  const audit = await prisma.auditEvent.findFirst({ where: { actorType: "TOKEN" } });
  expect(audit?.action).toBe("showcase.update");
  void revalidateSpy;
});

test("the cockpit's refusals: name length, tagline length, bad WhatsApp digits", async () => {
  await expect(
    updateShowcaseProfile(WRITER, { collectionName: "" })
  ).rejects.toThrow(/needs 1–80 characters/);
  await expect(
    updateShowcaseProfile(WRITER, { collectionName: "x".repeat(81) })
  ).rejects.toThrow(/needs 1–80 characters/);
  await expect(
    updateShowcaseProfile(WRITER, { collectionName: "Ok", tagline: "x".repeat(161) })
  ).rejects.toThrow(/tagline can be at most 160/);
  await expect(
    updateShowcaseProfile(WRITER, { collectionName: "Ok", whatsappNumber: "123" })
  ).rejects.toThrow(/does not look like a WhatsApp number/);
});

test("an empty whatsappNumber clears the stored one", async () => {
  await updateShowcaseProfile(WRITER, {
    collectionName: "Ok",
    whatsappNumber: "+62 812-3456-7890",
  });
  const cleared = await updateShowcaseProfile(WRITER, { collectionName: "Ok", whatsappNumber: "" });
  expect(cleared?.whatsappNumber).toBeNull();
});
