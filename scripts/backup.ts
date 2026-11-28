import "dotenv/config";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { prisma } from "../src/lib/db";
import { bindLogger } from "../src/lib/logger";
import {
  backupBaseFolder,
  buildBackupPlan,
  buildDumpDockerArgs,
  buildBackupManifest,
  buildOffsitePlan,
} from "../src/lib/backup/plan";
import JSZip from "jszip";
import {
  fetchPhotoBytes,
  isPhotoStorageConfigured,
  originalDownloadUrl,
} from "../src/lib/photos/cloudinary";

// The family's backup command (data-out ticket 03). Run it on the family's
// own PC — never on the hosting platform, where time and size limits would
// fight a real-sized archive:
//
//   DATABASE_URL="<neon pooled url>" npm run backup
//
// It writes backups/<yyyy-mm-dd>/ with database.sql (a standard SQL dump via
// the project's Docker Postgres image — no local Postgres install needed),
// every Cloudinary photo in a readable folder per piece, and index.txt
// explaining the layout. The pasted URL is read from the environment only
// and is never printed or stored.

const execFileAsync = promisify(execFile);

// The database dump runs inside a Dockerized Postgres image, so nothing
// needs installing. The image must be AT LEAST as new as the server being
// dumped (pg_dump refuses older-version servers): production Neon runs
// Postgres 18, and an 18 pg_dump can still dump the local 17. The volume
// mount wants a Docker-style absolute path; Windows drive paths work once
// backslashes are gone. Inside the container "localhost" is the container
// itself — a database running on the family's PC is reached through Docker
// Desktop's host.docker.internal alias instead (public hosts like Neon are
// unaffected).
// Kept for the error-path redaction: dump failures may still name the
// host-mapped URL form from older runs.
function dumpTargetUrl(databaseUrl: string): string {
  return databaseUrl.replace(/@(localhost|127\.0\.0\.1)(?=[:/])/, "@host.docker.internal");
}

async function dumpDatabase(databaseUrl: string, outDir: string) {
  const mounted = process.platform === "win32" ? outDir.replace(/\\/g, "/") : outDir;
  // Batch F: the password rides in a libpq pgpass file on its own read-only
  // mount — never in the docker argv. The container copies it to /tmp and
  // tightens the mode: Windows mounts present world-readable bits that
  // libpq would refuse to trust.
  const pgpassDir = mkdtempSync(path.join(tmpdir(), "backup-pgpass-"));
  const pgpassMount = process.platform === "win32" ? pgpassDir.replace(/\\/g, "/") : pgpassDir;
  const { args, pgpassContent } = buildDumpDockerArgs({
    outMount: mounted,
    pgpassMount,
    databaseUrl,
  });
  writeFileSync(path.join(pgpassDir, ".pgpass"), pgpassContent, { mode: 0o600 });
  try {
    await execFileAsync("docker", args, { timeout: 10 * 60 * 1000 });
  } catch (error) {
    // Node's execFile rejection embeds the ENTIRE command line — including
    // the --dbname URL with its password — in error.message. Prefer the
    // dump's own stderr, and redact both URL forms from anything that does
    // get through: ticket 03's rule is that the pasted URL is never
    // printed (code-review fix, 2026-11-04).
    const stderr = (error as { stderr?: string }).stderr;
    const raw: string = stderr || (error instanceof Error ? error.message : String(error));
    // The full URL (both forms) and, as defense in depth, the bare host —
    // libpq/Prisma messages may name the host without the credentials.
    let host: string | null = null;
    try {
      host = new URL(databaseUrl).hostname;
    } catch {
      // Not a parseable URL — the full-URL redactions still apply.
    }
    const redacted: string | undefined = raw
      .split("\n")
      .map((line: string) => line.trim())
      .filter(Boolean)
      .map((line: string) =>
        [databaseUrl, dumpTargetUrl(databaseUrl), pgpassDir, pgpassMount].reduce(
          (text: string, secret: string) =>
            text.startsWith("<database-")
              ? text
              : text.split(secret).join(secret === pgpassDir || secret === pgpassMount ? "<pgpass-path>" : "<database-url>"),
          line
        )
      )
      .map((line: string) => (host ? line.split(host).join("<database-host>") : line))
      .filter((line: string) => !line.startsWith("Command failed:"))
      .find(Boolean);
    throw new Error(
      `The database dump failed — is the database URL right and reachable? ${redacted ?? "no detail available"}`
    );
  } finally {
    // The pgpass temp file lives for the dump and not a moment longer.
    rmSync(pgpassDir, { recursive: true, force: true });
  }
}

// Same-day runs each get their own numbered folder: 2026-11-04-01, -02, …
// (Owner request, 2026-11-04). The number is whatever this machine has not
// used yet for the date — first run of the day is 01.
function nextSequenceFor(base: string): number {
  const root = path.join(process.cwd(), "backups");
  if (!existsSync(root)) return 1;
  const pattern = new RegExp(`^${base}-(\\d+)$`);
  const used = readdirSync(root)
    .map((name) => name.match(pattern)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number);
  return (used.length > 0 ? Math.max(...used) : 0) + 1;
}

// The tables a backup counts, in schema order. A new model joins this
  // list — the manifest's row counts are only as honest as it is.
const BACKUP_TABLES = [
  "User",
  "Session",
  "Item",
  "Photo",
  "Comparable",
  "Valuation",
  "ForwarderRate",
  "Marketplace",
  "Listing",
  "Sale",
  "SocialPost",
  "LifecycleEvent",
  "SocialPlatform",
  "PricingSetting",
  "ShowcaseSetting",
] as const;

async function main() {
  const startedAt = new Date();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "No database URL. Paste the production URL into the environment for this run:\n" +
        '  DATABASE_URL="<neon pooled url>" npm run backup\n' +
        "The URL is never stored or printed."
    );
  }

  try {
    await execFileAsync("docker", ["info"], { timeout: 30_000 });
  } catch {
    throw new Error(
      "Docker is not reachable. Start Docker Desktop, wait for it to run, then try again."
    );
  }

  const [items, heroRow] = await Promise.all([
    prisma.item.findMany({
      orderBy: { name: "asc" },
      select: {
        name: true,
        slug: true,
        nameAlt: true,
        category: true,
        state: true,
        provenance: true,
        provenanceAlt: true,
        conditionNotes: true,
        attributes: true,
        skbcbScanPublicId: true,
        skbcbScanFormat: true,
        photos: { orderBy: { position: "asc" } },
      },
    }),
    prisma.showcaseSetting.findUnique({
      where: { id: "main" },
      select: { heroImagePublicId: true, heroImageFormat: true },
    }),
  ]);

  const now = new Date();
  const plan = buildBackupPlan(
    items.map((item) => ({
      name: item.name,
      slug: item.slug,
      nameAlt: item.nameAlt,
      category: item.category,
      state: item.state,
      provenance: item.provenance,
      provenanceAlt: item.provenanceAlt,
      conditionNotes: item.conditionNotes,
      attributes: (item.attributes ?? {}) as Record<string, unknown>,
      photos: item.photos.map((photo) => ({
        publicId: photo.publicId,
        format: photo.format,
        position: photo.position,
      })),
      certificateScan:
        item.skbcbScanPublicId && item.skbcbScanFormat
          ? { publicId: item.skbcbScanPublicId, format: item.skbcbScanFormat }
          : null,
    })),
    heroRow?.heroImagePublicId && heroRow?.heroImageFormat
      ? { publicId: heroRow.heroImagePublicId, format: heroRow.heroImageFormat }
      : null,
    now,
    nextSequenceFor(backupBaseFolder(now))
  );

  const outDir = path.join(process.cwd(), "backups", plan.dateFolder);
  // Batch F: the POSIX modes are recorded for portability; on Windows, NTFS
  // ACLs — not these bits — are what actually protect the folder.
  await mkdir(path.join(outDir, "photos"), { recursive: true, mode: 0o700 });

  // The readable records first (tiny files) — every piece's folder gets its
  // piece.txt even if its photos fail later.
  for (const file of plan.textFiles) {
    const destination = path.join(outDir, file.relativePath);
    await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
    await writeFile(destination, file.content, { encoding: "utf8", mode: 0o600 });
  }

  process.stdout.write("Dumping the database (this can take a minute)...\n");
  await dumpDatabase(databaseUrl, outDir);

  // Photos: the stored originals, one file per plan entry. A download that
  // fails becomes a note in index.txt — never a broken backup.
  const notes: string[] = [];
  let downloaded = 0;
  let failed = 0;
  if (isPhotoStorageConfigured()) {
    for (const entry of plan.entries) {
      // Phase 5 step 1: certificate scans are restricted assets — their
      // download URLs carry the delivery signature.
      const url = originalDownloadUrl(entry.source);
      const destination = path.join(outDir, entry.relativePath);
      try {
        if (!url) throw new Error("photo storage not configured");
        const bytes = await fetchPhotoBytes(url);
        if (bytes === null) throw new Error("download failed");
        await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
        await writeFile(destination, bytes, { mode: 0o600 });
        downloaded += 1;
      } catch (error) {
        failed += 1;
        notes.push(
          `  ${entry.relativePath}: not downloaded (${error instanceof Error ? error.message : "unknown error"})`
        );
      }
    }
  } else {
    notes.push("  Photo storage is not configured on this machine — NO photos were backed up.");
  }

  const indexLines = [
    ...plan.indexLines,
    "",
    `Photos downloaded: ${downloaded}${failed > 0 ? ` — failed: ${failed}` : ""}`,
    ...(notes.length > 0 ? ["Notes:", ...notes] : []),
    "",
  ];
  await writeFile(path.join(outDir, "index.txt"), indexLines.join("\n"), {
    mode: 0o600,
  });

  // Phase 2 (PR 7): the manifest — the backup verifies itself. The sha256
  // pins the dump's exact bytes; row counts make a restore drill check
  // facts instead of hopes.
  const tableRows: Record<string, number> = {};
  for (const table of BACKUP_TABLES) {
    const rows = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT COUNT(*)::bigint AS count FROM "${table}"`
    );
    tableRows[table] = Number(rows[0]?.count ?? 0);
  }
  const dumpPath = path.join(outDir, "database.sql");
  const databaseSqlSha256 = createHash("sha256")
    .update(readFileSync(dumpPath))
    .digest("hex");
  const manifest = buildBackupManifest({
    startedAt,
    finishedAt: new Date(),
    databaseUrl,
    tableRows,
    photos: { planned: plan.entries.length, fetched: downloaded, missed: failed },
    databaseSqlSha256,
  });
  await writeFile(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    { mode: 0o600 }
  );

  // Phase 2 PR 9 (Owner decision of record): the offsite copy. The folder is
  // zipped, age-encrypted with the Owner's recipient key, and copied to the
  // configured rclone remote — Google Drive never sees plaintext. Skipped
  // with a note when either OFFSITE_REMOTE or AGE_RECIPIENT is unset.
  const offsiteRemote = process.env.OFFSITE_REMOTE;
  const ageRecipient = process.env.AGE_RECIPIENT;
  if (offsiteRemote && ageRecipient) {
    const offsite = buildOffsitePlan({
      dateFolder: plan.dateFolder,
      remote: offsiteRemote,
      recipient: ageRecipient,
    });
    const zip = new JSZip();
    const addFolder = (dir: string, zipPath: string) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) addFolder(full, `${zipPath}/${entry}`);
        else zip.file(`${zipPath}/${entry}`, readFileSync(full));
      }
    };
    addFolder(outDir, plan.dateFolder);
    const zipBytes = await zip.generateAsync({ type: "nodebuffer" });
    await writeFile(offsite.archiveName, zipBytes, { mode: 0o600 });
    await execFileAsync("age", offsite.ageArgs, { timeout: 10 * 60 * 1000 });
    await execFileAsync("rclone", offsite.rcloneArgs, { timeout: 30 * 60 * 1000 });
    rmSync(offsite.archiveName, { force: true });
    rmSync(offsite.encryptedName, { force: true });
    process.stdout.write(
      `Offsite copy uploaded: ${offsiteRemote}/${offsite.encryptedName} (age-encrypted)\n`
    );
  } else {
    process.stdout.write(
      "Offsite copy skipped — set OFFSITE_REMOTE and AGE_RECIPIENT to enable (RUNBOOK §4).\n"
    );
  }

  // Phase 2 PR 13: the report channel — the platform's health endpoint and
  // staleness watch read the newest BackupReport row, so the backup reports
  // itself home. A failed POST is a logged warning, NEVER a failed backup.
  const reportUrl =
    process.env.BACKUP_REPORT_URL ??
    "https://antiques-nine.vercel.app/api/cron/backup-report";
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    try {
      const response = await fetch(reportUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${cronSecret}`,
        },
        body: JSON.stringify(manifest),
      });
      if (!response.ok) {
        throw new Error(`status ${response.status}`);
      }
      process.stdout.write("Backup report delivered to the platform.\n");
    } catch (error) {
      bindLogger("backup", null).warn("backup.reportFailed", {
        reportUrl,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  } else {
    process.stdout.write(
      "Backup report skipped — set CRON_SECRET to enable (the same secret the cron uses).\n"
    );
  }

  process.stdout.write(
    `Backup written to backups/${plan.dateFolder}\n` +
      `  database.sql + ${downloaded} photo file(s)` +
      `${failed > 0 ? ` (${failed} failed — see index.txt)` : ""}\n`
  );
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
