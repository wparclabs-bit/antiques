import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { GET } from "./route";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "User", "Session", "BackupReport", "ApiIdempotencyKey" CASCADE`
  );
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function call(secret?: string) {
  const headers = new Headers();
  if (secret !== undefined) headers.set("authorization", `Bearer ${secret}`);
  return GET(new Request("http://localhost/api/cron/maintenance", { headers }));
}

test("the cron endpoint refuses missing and wrong secrets", async () => {
  const noHeader = await call(undefined);
  expect(noHeader.status).toBe(401);

  const wrong = await call("not-the-secret");
  expect(wrong.status).toBe(401);
});

test("the cron endpoint accepts the configured secret", async () => {
  const response = await call("test-cron-secret");
  expect(response.status).toBe(200);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.ok).toBe(true);
  expect(body.purgedSessions).toBeTypeOf("number");
});

test("the purge deletes only expired sessions", async () => {
  const owner = await prisma.user.create({
    data: {
      email: "cron@test.local",
      name: "Cron Owner",
      passwordHash: await hashPassword("cron-password-1"),
    },
  });
  const expired = await prisma.session.create({
    data: { id: "expired-session", userId: owner.id, expiresAt: new Date(Date.now() - 60_000) },
  });
  const fresh = await prisma.session.create({
    data: { id: "fresh-session", userId: owner.id, expiresAt: new Date(Date.now() + 86_400_000) },
  });

  const response = await call("test-cron-secret");
  expect(response.status).toBe(200);

  expect(await prisma.session.findUnique({ where: { id: expired.id } })).toBeNull();
  expect(await prisma.session.findUnique({ where: { id: fresh.id } })).not.toBeNull();
});

test("expired idempotency keys are purged; live ones stay (file 03 §8)", async () => {
  await prisma.apiIdempotencyKey.create({
    data: {
      tokenHash: "t-expired",
      key: "expired",
      requestHash: "h",
      status: 201,
      responseBody: Buffer.from("{}"),
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  await prisma.apiIdempotencyKey.create({
    data: {
      tokenHash: "t-live",
      key: "live",
      requestHash: "h",
      status: 0,
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });

  const response = await call("test-cron-secret");
  expect(response.status).toBe(200);
  const body = (await response.json()) as { purgedIdempotencyKeys?: number };
  expect(body.purgedIdempotencyKeys).toBe(1);

  expect(await prisma.apiIdempotencyKey.count({ where: { key: "expired" } })).toBe(0);
  expect(await prisma.apiIdempotencyKey.count({ where: { key: "live" } })).toBe(1);
});

test("the orphan report is read-only and says unknown (null) when storage is unreachable", async () => {
  // No Cloudinary config in this runtime: the listing is unknown, and the
  // report says so with null — never a false empty. Nothing is deleted
  // either way: the route holds no destroy path.
  const response = await call("test-cron-secret");
  expect(response.status).toBe(200);
  const body = (await response.json()) as { orphans?: unknown };
  expect(body.orphans).toBeNull();
});

test("backup staleness: no report -> null, old report -> stale, fresh -> not", async () => {
  // Unknown (no report has ever landed — like before the first backup).
  const unknown = await call("test-cron-secret");
  expect(((await unknown.json()) as { backup: { stale: boolean | null } }).backup.stale).toBeNull();

  // A report whose backup finished 40 hours ago crosses the 36-hour line.
  await prisma.backupReport.create({
    data: {
      manifest: { finishedAt: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString() },
      sha256: "old",
    },
  });
  const stale = await call("test-cron-secret");
  expect(((await stale.json()) as { backup: { stale: boolean | null } }).backup.stale).toBe(true);

  // A 2-hour-old backup does not.
  await prisma.backupReport.create({
    data: {
      manifest: { finishedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() },
      sha256: "fresh",
    },
  });
  const fresh = await call("test-cron-secret");
  expect(((await fresh.json()) as { backup: { stale: boolean | null } }).backup.stale).toBe(false);
});
