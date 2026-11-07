import { pieceBase } from "@/lib/export/slug";
import { templateFor } from "@/lib/catalog/categories";
import type { ItemCategory } from "@/generated/prisma/enums";

// The backup plan (data-out ticket 03): a pure mapping from the family's
// production rows to the files a backup run writes. No I/O here — the
// command shell executes the plan (spawning the database dump, downloading
// photos, writing to disk). Keeping this pure is what makes the backup's
// naming rules testable without a database or the network.

export type BackupImageRow = { publicId: string; format: string };

export type BackupPhotoRow = BackupImageRow & { position: number };

export type BackupItemRow = {
  name: string;
  slug: string | null;
  photos: BackupPhotoRow[];
  // The SKBCB compliance scan (GLOSSARY.md) belongs to its piece: it is
  // archived inside that piece's folder, never loose.
  certificateScan: BackupImageRow | null;
  // The readable record (Owner add-on, 2026-11-04): each piece's folder
  // also carries piece.txt with this text, so the archive reads without
  // the app. Descriptive fields only — cost basis and sales stay in
  // database.sql, keeping piece.txt shareable.
  nameAlt: string | null;
  category: ItemCategory;
  state: string;
  provenance: string | null;
  provenanceAlt: string | null;
  conditionNotes: string | null;
  attributes: Record<string, unknown>;
};

export type BackupEntry = {
  source: BackupImageRow;
  relativePath: string;
};

export type BackupTextFile = { relativePath: string; content: string };

export type BackupPlan = {
  // The run's folder under backups/ — the date plus the same-day sequence
  // (YYYY-MM-DD-01, -02, …), so every run lands in its own folder and old
  // backups are never overwritten or mixed (Owner decision, 2026-11-04).
  dateFolder: string;
  entries: BackupEntry[];
  textFiles: BackupTextFile[];
  indexLines: string[];
};

// The date part of a backup folder, in the Owner's local time.
export function backupBaseFolder(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function section(title: string, body: string | null): string[] {
  if (!body || body.trim() === "") return [];
  return [title, body.trim(), ""];
}

// The piece's record as plain text: names, stories, condition, and the
// category template's details (dimensions etc.) with their labels and
// units. Empty fields simply don't appear.
function pieceText(item: BackupItemRow): string {
  const template = templateFor(item.category);
  const lines: string[] = [item.name.trim(), ""];
  if (item.nameAlt) lines.push(`English name: ${item.nameAlt.trim()}`, "");
  lines.push(`Category: ${template.label} — ${item.state}`, "");

  lines.push(...section("STORY", item.provenance));
  lines.push(...section("STORY (ENGLISH)", item.provenanceAlt));
  lines.push(...section("CONDITION", item.conditionNotes));

  const detailLines = template.fields
    .filter((field) => item.attributes[field.key] !== undefined)
    .map((field) => {
      const unit = field.unit ? ` ${field.unit}` : "";
      return `${field.label}: ${String(item.attributes[field.key])}${unit}`;
    });
  if (detailLines.length > 0) {
    lines.push("DETAILS", ...detailLines, "");
  }

  return lines.join("\n");
}

export function buildBackupPlan(
  items: BackupItemRow[],
  hero: BackupImageRow | null,
  now: Date = new Date(),
  // Which run this is for the date — the command shell counts the folders
  // it already has and passes the next number (first run of the day = 1).
  sequence: number = 1
): BackupPlan {
  const dateFolder = `${backupBaseFolder(now)}-${String(Math.max(1, sequence)).padStart(2, "0")}`;
  const entries: BackupEntry[] = [];
  const textFiles: BackupTextFile[] = [];
  const indexLines = [
    `Antiques backup ${dateFolder}`,
    "",
    "database.sql — the full production database (standard SQL; restores into any Postgres).",
    "",
    "One folder per piece — every file inside is named after the piece:",
  ];

  for (const item of items) {
    const folder = pieceBase(item.slug, item.name);
    textFiles.push({
      relativePath: `photos/${folder}/${folder}.txt`,
      content: pieceText(item),
    });
    const ordered = [...item.photos].sort((a, b) => a.position - b.position);
    for (const [index, photo] of ordered.entries()) {
      entries.push({
        source: { publicId: photo.publicId, format: photo.format },
        relativePath: `photos/${folder}/${folder}-${index + 1}.${photo.format}`,
      });
    }
    if (item.certificateScan) {
      entries.push({
        source: item.certificateScan,
        relativePath: `photos/${folder}/${folder}-certificate.${item.certificateScan.format}`,
      });
    }
    indexLines.push(
      `  ${folder} — ${item.name} (${ordered.length} photo${ordered.length === 1 ? "" : "s"})`
    );
  }

  if (hero) {
    entries.push({ source: hero, relativePath: `photos/_showcase/_showcase.${hero.format}` });
    indexLines.push("  _showcase — the Showcase hero image");
  }

  return { dateFolder, entries, textFiles, indexLines };
}

// Batch F: the database dump runs in Docker, and the password must never
// ride the command line — argv is visible in process listings and gets
// embedded verbatim in error messages. The planner returns the full argv
// (the --dbname URL carries its user, never the password) plus the libpq
// pgpass content that carries the secret on a private container mount; the
// container copies it to /tmp and tightens the mode, because Windows mounts
// present world-readable bits that libpq would refuse to trust.
export function buildDumpDockerArgs(input: {
  outMount: string;
  pgpassMount: string;
  databaseUrl: string;
}): { args: string[]; pgpassContent: string } {
  // Local databases run on the family PC: inside the container, localhost
  // is the container itself — Docker Desktop answers on host.docker.internal
  // instead (public hosts like Neon are unaffected). Not a secret; this is
  // the same mapping the script has always applied.
  const targetUrl = input.databaseUrl.replace(
    /@(localhost|127\.0\.0\.1)(?=[:/])/,
    "@host.docker.internal"
  );
  const url = new URL(targetUrl);
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  if (!user || !password) {
    throw new Error("The database URL must include its user and password.");
  }
  const passwordlessUrl = `${url.protocol}//${user}@${url.host}${url.pathname}${url.search}`;
  const shCommand =
    `cp /pgpass/.pgpass /tmp/.pgpass && chmod 600 /tmp/.pgpass && ` +
    `exec pg_dump --no-owner --no-privileges --dbname '${passwordlessUrl}' --file /out/database.sql`;
  return {
    args: [
      "run",
      "--rm",
      "-v", `${input.outMount}:/out`,
      "-v", `${input.pgpassMount}:/pgpass:ro`,
      "-e", "PGPASSFILE=/tmp/.pgpass",
      "postgres:18-alpine",
      "sh", "-c", shCommand,
    ],
    pgpassContent: `*:*:*:${user}:${password}\n`,
  };
}

// Batch (Phase 2 PR 7): the backup verifies itself. Every run writes a
// manifest next to the archive — when it ran, what it saw, how many rows
// and photos, and the database dump's sha256 — so a restore drill checks
// facts instead of hopes, and /api/health can read the newest one.
export type BackupManifest = {
  startedAt: string;
  finishedAt: string;
  // The database host only — never the user, password, or full URL.
  dbHost: string;
  tables: Record<string, number>;
  rowCount: number;
  photos: { planned: number; fetched: number; missed: number };
  databaseSqlSha256: string;
};

export function buildBackupManifest(input: {
  startedAt: Date;
  finishedAt: Date;
  databaseUrl: string;
  tableRows: Record<string, number>;
  photos: { planned: number; fetched: number; missed: number };
  databaseSqlSha256: string;
}): BackupManifest {
  const url = new URL(input.databaseUrl);
  const rowCount = Object.values(input.tableRows).reduce(
    (sum, rows) => sum + rows,
    0
  );
  return {
    startedAt: input.startedAt.toISOString(),
    finishedAt: input.finishedAt.toISOString(),
    dbHost: url.host,
    tables: input.tableRows,
    rowCount,
    photos: input.photos,
    databaseSqlSha256: input.databaseSqlSha256,
  };
}

// Phase 2 PR 9 (Owner decision of record): the offsite copy is an
// age-encrypted archive uploaded to Google Drive via rclone — the drive
// never sees plaintext. The planner names everything the two external
// commands need; backup.ts executes them only when OFFSITE_REMOTE and
// AGE_RECIPIENT are configured.
export function buildOffsitePlan(input: {
  dateFolder: string;
  remote: string;
  recipient: string;
}): { archiveName: string; encryptedName: string; ageArgs: string[]; rcloneArgs: string[] } {
  const archiveName = `${input.dateFolder}.zip`;
  const encryptedName = `${archiveName}.age`;
  return {
    archiveName,
    encryptedName,
    ageArgs: ["-r", input.recipient, "-o", encryptedName, archiveName],
    rcloneArgs: ["copy", encryptedName, `${input.remote}/`],
  };
}
