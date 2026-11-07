import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { GET } from "./route";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { cookieStore } from "@/test/browser-transport";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "User", "Session" CASCADE`);
  cookieStore.clear();
});

// Ticket .scratch/phase-2/issues/01: the public payload is the minimum the
// uptime pinger needs; the family's operational facts (lastBackupAt, item
// counts) require a signed-in cockpit login.

test("the public payload is exactly {status, db, cloudinary}", async () => {
  const response = await GET();

  expect(response.status).toBe(200);
  expect(response.headers.get("x-request-id")).toBeTruthy();
  expect(response.headers.get("cache-control")).toContain("no-store");

  const body = (await response.json()) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(["cloudinary", "db", "status"]);
  expect(body.status).toBe("ok");
  expect(body.db).toBe("up");
  expect(["configured", "unset"]).toContain(body.cloudinary);
});

test("a signed-in family login gets the operational facts too", async () => {
  const owner = await prisma.user.create({
    data: {
      email: "health@test.local",
      name: "Health Owner",
      passwordHash: await hashPassword("health-password-1"),
    },
  });
  const token = await createSession(owner.id);
  cookieStore.set(SESSION_COOKIE, token);

  const response = await GET();

  expect(response.status).toBe(200);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.status).toBe("ok");
  expect(body.items).toBeTypeOf("object");
  expect(
    body.lastBackupAt === null || !Number.isNaN(Date.parse(String(body.lastBackupAt)))
  ).toBe(true);
});

test("the pinger contract holds either way: status and db are always present", async () => {
  const anon = await (await GET()).json();
  expect(anon.status).toBe("ok");
  expect(anon.db).toBe("up");
});
