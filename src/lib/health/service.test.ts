import { expect, test, vi, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readLastBackupAt, getHealth } from "./service";

afterEach(() => vi.restoreAllMocks());

test("readLastBackupAt finds the newest manifest's finishedAt", () => {
  const base = mkdtempSync(path.join(tmpdir(), "health-"));
  try {
    mkdirSync(path.join(base, "2026-11-06-02"));
    writeFileSync(
      path.join(base, "2026-11-06-02", "manifest.json"),
      JSON.stringify({ finishedAt: "2026-11-06T18:00:00.000Z" })
    );
    mkdirSync(path.join(base, "2026-11-07-01"));
    writeFileSync(
      path.join(base, "2026-11-07-01", "manifest.json"),
      JSON.stringify({ finishedAt: "2026-11-07T09:30:00.000Z" })
    );
    expect(readLastBackupAt(base)).toBe("2026-11-07T09:30:00.000Z");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("readLastBackupAt: no backups folder, or a folder without a manifest, is null", () => {
  expect(readLastBackupAt(path.join(tmpdir(), "health-nothing-here"))).toBeNull();
  const base = mkdtempSync(path.join(tmpdir(), "health-"));
  try {
    mkdirSync(path.join(base, "2026-11-07-01"));
    expect(readLastBackupAt(base)).toBeNull();
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("getHealth reports the live test database and item counts by state", async () => {
  const report = await getHealth();
  expect(report.db).toBe("up");
  expect(report.status).toBe("ok");
  expect(typeof report.items).toBe("object");
  // The project backups/ folder may hold real smoke-run manifests — any
  // value present must parse as a date; null is equally fine.
  expect(
    report.lastBackupAt === null || !Number.isNaN(Date.parse(report.lastBackupAt))
  ).toBe(true);
});
