import { expect, test } from "vitest";

// ---------------------------------------------------------------------------
// Backup plan tests (data-out ticket 03). The plan builder is pure — rows
// in, file plan out — so these need no database, no network, no mocks. The
// expected values are literals: a fixed date, hand-named folders.
// ---------------------------------------------------------------------------

import { buildBackupPlan, type BackupItemRow } from "@/lib/backup/plan";

const NOV_4_2026 = new Date(2026, 10, 4, 9, 30); // local time, month index 10 = November

function item(overrides: Partial<BackupItemRow> = {}): BackupItemRow {
  return {
    name: "Kursi Rotan Anyam Jati Tua",
    slug: "kursi-rotan-anyam-jati-tua",
    photos: [
      { publicId: "antiques/items/a", format: "jpg", position: 1 },
      { publicId: "antiques/items/b", format: "jpg", position: 2 },
    ],
    certificateScan: null,
    ...overrides,
  };
}

test("the plan is filed under the run's date, yyyy-mm-dd", () => {
  const plan = buildBackupPlan([item()], null, NOV_4_2026);
  expect(plan.dateFolder).toBe("2026-11-04");
});

test("each piece gets its slug folder with position-ordered photo names", () => {
  const plan = buildBackupPlan([item()], null, NOV_4_2026);
  expect(plan.entries.map((entry) => entry.relativePath)).toEqual([
    "photos/kursi-rotan-anyam-jati-tua/photo-1.jpg",
    "photos/kursi-rotan-anyam-jati-tua/photo-2.jpg",
  ]);
});

test("photos are numbered by their position order, not their input order", () => {
  const shuffled = item({
    photos: [
      { publicId: "antiques/items/late", format: "jpg", position: 3 },
      { publicId: "antiques/items/first", format: "jpg", position: 1 },
      { publicId: "antiques/items/middle", format: "jpg", position: 2 },
    ],
  });
  const plan = buildBackupPlan([shuffled], null, NOV_4_2026);
  expect(plan.entries.map((entry) => entry.source.publicId)).toEqual([
    "antiques/items/first",
    "antiques/items/middle",
    "antiques/items/late",
  ]);
  expect(plan.entries.map((entry) => entry.relativePath)).toEqual([
    "photos/kursi-rotan-anyam-jati-tua/photo-1.jpg",
    "photos/kursi-rotan-anyam-jati-tua/photo-2.jpg",
    "photos/kursi-rotan-anyam-jati-tua/photo-3.jpg",
  ]);
});

test("a piece without a slug falls back to a readable folder from its name", () => {
  const unnamed = item({ name: "Meja Marmer Bulet 1", slug: null, photos: [] });
  const plan = buildBackupPlan([unnamed], null, NOV_4_2026);
  expect(plan.indexLines.join("\n")).toContain("meja-marmer-bulet-1 — Meja Marmer Bulet 1");
});

test("a certificate scan lands inside its piece's folder", () => {
  const certified = item({
    certificateScan: { publicId: "antiques/certificates/scan-1", format: "pdf" },
  });
  const plan = buildBackupPlan([certified], null, NOV_4_2026);
  expect(plan.entries.map((entry) => entry.relativePath)).toContain(
    "photos/kursi-rotan-anyam-jati-tua/certificate-scan.pdf"
  );
});

test("the showcase hero gets its own folder", () => {
  const plan = buildBackupPlan(
    [item()],
    { publicId: "antiques/showcase/hero", format: "webp" },
    NOV_4_2026
  );
  expect(plan.entries.map((entry) => entry.relativePath)).toContain(
    "photos/_showcase/hero.webp"
  );
  expect(plan.indexLines.join("\n")).toContain("_showcase");
});

test("the index maps every folder to its piece, including photo-less pieces", () => {
  const plan = buildBackupPlan([item(), item({ name: "Guci Kayu Jati", slug: "guci-kayu-jati", photos: [] })], null, NOV_4_2026);
  const index = plan.indexLines.join("\n");
  expect(index).toContain("kursi-rotan-anyam-jati-tua — Kursi Rotan Anyam Jati Tua (2 photos)");
  expect(index).toContain("guci-kayu-jati — Guci Kayu Jati (0 photos)");
  expect(index).toContain("database.sql");
});
