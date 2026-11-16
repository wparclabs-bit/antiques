import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import { recordPostingLog } from "@/lib/social/write-service";
import type { Principal } from "@/lib/catalog/service";

// Phase 4 (PR 4.4): the posting-log write. The log records wherever the
// family actually posted — platform free text (≤60), the 14-hour future
// slack, the link rules, notes ≤200. Scope catalog:write per the matrix.

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;
const USER: Principal = { kind: "user", user: OWNER };
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "poster", scopes: ["catalog:write"] },
};

const POST_INPUT = {
  platform: "Instagram",
  postedOn: "2026-11-16",
  url: "https://instagram.com/p/abc123",
  notes: "Carousel post",
};

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Item", "Photo", "SocialPost", "AuditEvent", "LifecycleEvent", "User" CASCADE`
  );
});

async function seedItem() {
  return prisma.item.create({
    data: {
      name: "Meja Konsul",
      category: "FURNITURE",
      state: "LISTED",
      fiftyYearsOld: true,
      attributes: { material: "Mahoni", heightCm: 80, widthCm: 120, depthCm: 60 },
      photos: { create: { publicId: "antiques/items/p1", format: "jpg", width: 10, height: 10, position: 1 } },
    },
  });
}

test("a token without catalog:write is refused", async () => {
  const item = await seedItem();
  const reader: Principal = { kind: "token", row: { id: "t", name: "r", scopes: ["catalog:read"] } };
  await expect(recordPostingLog(reader, item.id, POST_INPUT)).rejects.toThrow(ForbiddenError);
});

test("the posting lands with the token's audit row; the cockpit path stays audit-free", async () => {
  const item = await seedItem();

  const post = await recordPostingLog(WRITER, item.id, POST_INPUT, { requestId: "req_p1" });
  expect(post?.platform).toBe("Instagram");
  expect(post?.url).toBe("https://instagram.com/p/abc123");

  const audit = await prisma.auditEvent.findFirst({ where: { actorType: "TOKEN" } });
  expect(audit?.action).toBe("social.post.log");

  await recordPostingLog(USER, item.id, POST_INPUT);
  expect(await prisma.auditEvent.count({ where: { actorType: "USER" } })).toBe(0);
});

test("the cockpit's field rules: platform, date slack, link host, notes cap", async () => {
  const item = await seedItem();
  await expect(recordPostingLog(WRITER, item.id, { ...POST_INPUT, platform: "" })).rejects.toThrow(
    /Enter where this was posted/
  );
  await expect(recordPostingLog(WRITER, item.id, { ...POST_INPUT, postedOn: "2030-01-01" })).rejects.toThrow(
    /posting date cannot be in the future/
  );
  await expect(recordPostingLog(WRITER, item.id, { ...POST_INPUT, url: "not-a-link" })).rejects.toThrow(
    /must start with http/
  );
  await expect(recordPostingLog(WRITER, item.id, { ...POST_INPUT, notes: "x".repeat(201) })).rejects.toThrow(
    /limited to 200 characters/
  );
  expect(await recordPostingLog(WRITER, "no-such-id", POST_INPUT)).toBeNull();
});
