import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { auditWrite } from "@/lib/api/audit";

// Phase 4 (PR 4.1): the TOKEN-actor audit writer (file 03 §11). Every API
// write commits one AuditEvent in the SAME transaction as its mutation —
// "a rollback takes it back, so the trail cannot lie". The suite proves
// both halves: the row lands with the write, and the row vanishes when the
// write rolls back.

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "AuditEvent" CASCADE`);
});

test("auditWrite records the TOKEN actor with its context", async () => {
  await prisma.$transaction(async (tx) => {
    await auditWrite(tx, {
      actorId: "token-1",
      action: "item.update",
      resource: "Item:cmhx",
      before: { name: "Old" },
      after: { name: "New" },
      requestId: "req_9",
      ip: "1.2.3.4",
    });
  });
  const rows = await prisma.auditEvent.findMany();
  expect(rows).toHaveLength(1);
  expect(rows[0].actorType).toBe("TOKEN");
  expect(rows[0].actorId).toBe("token-1");
  expect(rows[0].action).toBe("item.update");
  expect(rows[0].resource).toBe("Item:cmhx");
  expect(rows[0].before).toEqual({ name: "Old" });
  expect(rows[0].after).toEqual({ name: "New" });
  expect(rows[0].requestId).toBe("req_9");
  expect(rows[0].ip).toBe("1.2.3.4");
});

test("a rolled-back mutation takes its audit row with it", async () => {
  await expect(
    prisma.$transaction(async (tx) => {
      await auditWrite(tx, {
        actorId: "token-1",
        action: "item.update",
        resource: "Item:cmhx",
        after: { name: "Ghost" },
      });
      throw new Error("the mutation failed");
    })
  ).rejects.toThrow("the mutation failed");
  expect(await prisma.auditEvent.count()).toBe(0);
});

test("before/after are optional — a create has no before", async () => {
  await prisma.$transaction(async (tx) => {
    await auditWrite(tx, {
      actorId: "token-1",
      action: "item.create",
      resource: "Item:cmhx",
      after: { name: "New" },
    });
  });
  const rows = await prisma.auditEvent.findMany();
  expect(rows[0].before).toBeNull();
});
