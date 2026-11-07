import { expect, test } from "vitest";

// ---------------------------------------------------------------------------
// Backup plan tests (data-out ticket 03). The plan builder is pure — rows
// in, file plan out — so these need no database, no network, no mocks. The
// expected values are literals: a fixed date, hand-named folders.
// ---------------------------------------------------------------------------

import { buildBackupPlan, buildBackupManifest, buildDumpDockerArgs, type BackupItemRow } from "@/lib/backup/plan";

const NOV_4_2026 = new Date(2026, 10, 4, 9, 30); // local time, month index 10 = November

function item(overrides: Partial<BackupItemRow> = {}): BackupItemRow {
  return {
    name: "Kursi Rotan Anyam Jati Tua",
    slug: "kursi-rotan-anyam-jati-tua",
    nameAlt: "Antique Teak Armchair with Woven Rattan",
    category: "SEATING",
    state: "CATALOGED",
    provenance: "Dari rumah nenek di Bandung.",
    provenanceAlt: "From grandmother's house in Bandung.",
    conditionNotes: "Some wear consistent with age.",
    attributes: { material: "Teak", heightCm: 110, widthCm: 50, depthCm: 55 },
    photos: [
      { publicId: "antiques/items/a", format: "jpg", position: 1 },
      { publicId: "antiques/items/b", format: "jpg", position: 2 },
    ],
    certificateScan: null,
    ...overrides,
  };
}

test("the plan is filed under the run's date with its same-day sequence, yyyy-mm-dd-NN", () => {
  const plan = buildBackupPlan([item()], null, NOV_4_2026);
  expect(plan.dateFolder).toBe("2026-11-04-01");
  const second = buildBackupPlan([item()], null, NOV_4_2026, 2);
  expect(second.dateFolder).toBe("2026-11-04-02");
  const third = buildBackupPlan([item()], null, NOV_4_2026, 3);
  expect(third.dateFolder).toBe("2026-11-04-03");
});

test("each piece gets its slug folder with position-ordered photo names", () => {
  const plan = buildBackupPlan([item()], null, NOV_4_2026);
  expect(plan.entries.map((entry) => entry.relativePath)).toEqual([
    "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua-1.jpg",
    "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua-2.jpg",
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
    "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua-1.jpg",
    "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua-2.jpg",
    "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua-3.jpg",
  ]);
});

test("a piece without a slug falls back to a readable folder from its name", () => {
  const unnamed = item({ name: "Meja Marmer Bulet 1", slug: null, photos: [] });
  const plan = buildBackupPlan([unnamed], null, NOV_4_2026);
  expect(plan.indexLines.join("\n")).toContain("meja-marmer-bulet-1 — Meja Marmer Bulet 1");
});

test("a certificate scan lands inside its piece's folder, named after the piece", () => {
  const certified = item({
    certificateScan: { publicId: "antiques/certificates/scan-1", format: "pdf" },
  });
  const plan = buildBackupPlan([certified], null, NOV_4_2026);
  expect(plan.entries.map((entry) => entry.relativePath)).toContain(
    "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua-certificate.pdf"
  );
});

test("the showcase hero gets its own folder, named after the folder", () => {
  const plan = buildBackupPlan(
    [item()],
    { publicId: "antiques/showcase/hero", format: "webp" },
    NOV_4_2026
  );
  expect(plan.entries.map((entry) => entry.relativePath)).toContain(
    "photos/_showcase/_showcase.webp"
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

// The readable record (Owner add-on, 2026-11-04): each piece's folder also
// carries piece.txt — name, story, condition, and the category's details
// (dimensions etc.) in plain text, so the archive reads without the app.

test("each piece's folder carries a text record named after the piece", () => {
  const plan = buildBackupPlan([item()], null, NOV_4_2026);
  const text = plan.textFiles.find(
    (file) =>
      file.relativePath ===
      "photos/kursi-rotan-anyam-jati-tua/kursi-rotan-anyam-jati-tua.txt"
  );
  expect(text).toBeDefined();
  const content = text!.content;
  expect(content).toContain("Kursi Rotan Anyam Jati Tua");
  expect(content).toContain("English name: Antique Teak Armchair with Woven Rattan");
  expect(content).toContain("STORY");
  expect(content).toContain("Dari rumah nenek di Bandung.");
  expect(content).toContain("From grandmother's house in Bandung.");
  expect(content).toContain("CONDITION");
  expect(content).toContain("Some wear consistent with age.");
  // Details render the category template's labels and units.
  expect(content).toContain("Wood / material: Teak");
  expect(content).toContain("Height: 110 cm");
  expect(content).toContain("Width: 50 cm");
  expect(content).toContain("Depth: 55 cm");
});

test("empty sections stay out of the text record", () => {
  const sparse = item({
    nameAlt: null,
    provenanceAlt: null,
    conditionNotes: null,
    attributes: {},
  });
  const plan = buildBackupPlan([sparse], null, NOV_4_2026);
  const content = plan.textFiles[0]!.content;
  expect(content).not.toContain("English name:");
  expect(content).not.toContain("STORY (ENGLISH)");
  expect(content).not.toContain("CONDITION");
  expect(content).not.toContain("DETAILS");
  // The main story is still there.
  expect(content).toContain("Dari rumah nenek di Bandung.");
});

// ---------------------------------------------------------------------------
// Batch F: the dump's docker argv is planned here, so the secret's absence
// from it is pinned as a unit fact — no process listing required.
// ---------------------------------------------------------------------------

test("buildDumpDockerArgs keeps the password out of argv and in the pgpass file", () => {
  const out = buildDumpDockerArgs({
    outMount: "/d/WingAI/Projects/Antiques/backups/2026-11-07-01",
    pgpassMount: "/c/Users/user/AppData/Local/Temp/backup-pgpass-xyz",
    databaseUrl:
      "postgresql://owner:secret%40pass@ep-quiet.test.amazonaws.com/neondb?sslmode=require",
  });
  const argv = out.args.join(" ");
  expect(argv).not.toContain("secret%40pass");
  expect(argv).not.toContain("secret@pass");
  expect(out.pgpassContent).toBe("*:*:*:owner:secret@pass\n");
  expect(out.args).toContain("PGPASSFILE=/tmp/.pgpass");
  expect(argv).toContain("owner@ep-quiet.test.amazonaws.com");
  expect(argv).toContain("postgres:18-alpine");
  expect(argv).toContain("/out/database.sql");
});

test("buildDumpDockerArgs refuses a URL without credentials", () => {
  expect(() =>
    buildDumpDockerArgs({
      outMount: "/out",
      pgpassMount: "/pgpass",
      databaseUrl: "postgresql://ep-quiet.test.amazonaws.com/neondb",
    })
  ).toThrow(/user and password/);
});

test("buildDumpDockerArgs maps a localhost database to host.docker.internal", () => {
  const out = buildDumpDockerArgs({
    outMount: "/out",
    pgpassMount: "/pgpass",
    databaseUrl: "postgresql://antiques:antiques@localhost:5432/antiques_dev",
  });
  const argv = out.args.join(" ");
  expect(argv).toContain("antiques@host.docker.internal:5432/antiques_dev");
  expect(argv).not.toContain("@localhost:5432");
  expect(out.pgpassContent).toBe("*:*:*:antiques:antiques\n");
});

test("buildBackupManifest keeps credentials out and sums the rows", () => {
  const manifest = buildBackupManifest({
    startedAt: new Date("2026-11-07T09:00:00Z"),
    finishedAt: new Date("2026-11-07T09:01:30Z"),
    databaseUrl:
      "postgresql://owner:supersecret@ep-quiet.neon.tech/neondb?sslmode=require",
    tableRows: { User: 3, Item: 41, Photo: 113 },
    photos: { planned: 113, fetched: 113, missed: 0 },
    databaseSqlSha256: "abc123",
  });
  const serialized = JSON.stringify(manifest);
  expect(serialized).not.toContain("supersecret");
  expect(serialized).not.toContain("owner@");
  expect(manifest.dbHost).toBe("ep-quiet.neon.tech");
  expect(manifest.rowCount).toBe(157);
  expect(manifest.startedAt).toBe("2026-11-07T09:00:00.000Z");
  expect(manifest.databaseSqlSha256).toBe("abc123");
  expect(manifest.photos).toEqual({ planned: 113, fetched: 113, missed: 0 });
});

// ---------------------------------------------------------------------------
// Phase 2 PR 9: the offsite copy plan. The archive is age-encrypted before
// it leaves the PC — Google Drive never sees plaintext — and the planner
// names everything the two commands need.
// ---------------------------------------------------------------------------

import { buildOffsitePlan } from "@/lib/backup/plan";

test("buildOffsitePlan names the zip, the age file, and the rclone arguments", () => {
  const plan = buildOffsitePlan({
    dateFolder: "2026-11-07-04",
    remote: "gdrive:antiques-backups",
    recipient: "age1abcdefghijklmnopqrstuvwxyz0123456789012345678901234567890123",
  });
  expect(plan.archiveName).toBe("2026-11-07-04.zip");
  expect(plan.encryptedName).toBe("2026-11-07-04.zip.age");
  expect(plan.ageArgs).toEqual([
    "-r",
    "age1abcdefghijklmnopqrstuvwxyz0123456789012345678901234567890123",
    "-o",
    "2026-11-07-04.zip.age",
    "2026-11-07-04.zip",
  ]);
  expect(plan.rcloneArgs).toEqual([
    "copy",
    "2026-11-07-04.zip.age",
    "gdrive:antiques-backups/",
  ]);
});
