import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { POST } from "./route";
import { prisma } from "@/lib/db";

const SECRET = "test-report-secret";

function call(manifest: unknown, secret: string | null = SECRET) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (secret !== null) headers.authorization = `Bearer ${secret}`;
  return POST(
    new Request("http://localhost/api/cron/backup-report", {
      method: "POST",
      headers,
      body: JSON.stringify(manifest),
    })
  );
}

const goodManifest = {
  startedAt: "2026-11-07T12:00:00.000Z",
  finishedAt: "2026-11-07T12:01:30.000Z",
  dbHost: "ep-quiet.neon.tech",
  tables: { User: 3, Item: 41 },
  rowCount: 44,
  photos: { planned: 113, fetched: 113, missed: 0 },
  databaseSqlSha256: "abc123def456",
};

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "BackupReport" CASCADE`);
  vi.stubEnv("CRON_SECRET", SECRET);
});

test("stores a report and keeps the last 14, purging older ones in the same transaction", async () => {
  // 13 pre-existing reports (oldest first); the new one makes 14 — nothing
  // purged yet. Then one more: 15 total → the oldest falls off.
  for (let i = 0; i < 13; i++) {
    await prisma.backupReport.create({
      data: {
        manifest: { finishedAt: `2026-11-0${(i % 7) + 1}T00:00:00.000Z`, databaseSqlSha256: `old-${i}` },
        sha256: `old-${i}`,
      },
    });
  }

  const first = await call(goodManifest);
  expect(first.status).toBe(201);
  expect(await prisma.backupReport.count()).toBe(14);

  await call({ ...goodManifest, databaseSqlSha256: "newest" });
  const all = await prisma.backupReport.findMany({ orderBy: { receivedAt: "desc" } });
  expect(all).toHaveLength(14);
  expect(all[0].sha256).toBe("newest");
  // The oldest of the original 13 was purged with the overflow.
  expect(await prisma.backupReport.count({ where: { sha256: "old-0" } })).toBe(0);
});

test("refuses missing and wrong secrets, and a body without a checksum", async () => {
  const noSecret = await call(goodManifest, null);
  expect(noSecret.status).toBe(401);

  const wrongSecret = await call(goodManifest, "wrong");
  expect(wrongSecret.status).toBe(401);

  const noSha = await call({ finishedAt: "2026-11-07T12:00:00.000Z" });
  expect(noSha.status).toBe(400);
});

test("the stored row round-trips the manifest", async () => {
  await call(goodManifest);
  const row = await prisma.backupReport.findFirst();
  expect(row?.sha256).toBe("abc123def456");
  expect((row?.manifest as { dbHost?: string }).dbHost).toBe("ep-quiet.neon.tech");
});
