import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getHealth, latestBackupFinishedAt } from "./service";
import { prisma } from "@/lib/db";

// Platform-side truth (Phase 2 PR 13): lastBackupAt comes from the newest
// BackupReport row — the manifest the backup POSTed home — not from the
// local filesystem, which the hosting platform never sees.

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "BackupReport", "Item" CASCADE`);
});

afterEach(() => vi.restoreAllMocks());

test("latestBackupFinishedAt reads the newest report's finishedAt", async () => {
  await prisma.backupReport.create({
    data: {
      manifest: { finishedAt: "2026-11-06T18:00:00.000Z" },
      sha256: "older",
    },
  });
  await prisma.backupReport.create({
    data: {
      manifest: { finishedAt: "2026-11-07T09:30:00.000Z" },
      sha256: "newer",
    },
  });
  expect(await latestBackupFinishedAt()).toBe("2026-11-07T09:30:00.000Z");
});

test("latestBackupFinishedAt is null when no backup has reported", async () => {
  expect(await latestBackupFinishedAt()).toBeNull();
});

test("getHealth reports the live test database and reflects the reported backup", async () => {
  await prisma.backupReport.create({
    data: {
      manifest: { finishedAt: "2026-11-07T09:30:00.000Z" },
      sha256: "reported",
    },
  });
  const report = await getHealth();
  expect(report.db).toBe("up");
  expect(report.status).toBe("ok");
  expect(typeof report.items).toBe("object");
  expect(report.lastBackupAt).toBe("2026-11-07T09:30:00.000Z");
});

test("getHealth degrades to db:down when the database is unreachable", async () => {
  vi.spyOn(
    await import("@/lib/db").then((m) => m.prisma),
    "$queryRaw"
  ).mockImplementation(() => {
    throw new Error("connection refused");
  });
  const report = await getHealth();
  expect(report.db).toBe("down");
  expect(report.status).toBe("degraded");
});
