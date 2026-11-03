import "dotenv/config";
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { prisma } from "../src/lib/db";
import { backupBaseFolder, buildBackupPlan } from "../src/lib/backup/plan";
import {
  isPhotoStorageConfigured,
  originalUrl,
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
function dumpTargetUrl(databaseUrl: string): string {
  return databaseUrl.replace(/@(localhost|127\.0\.0\.1)(?=[:/])/, "@host.docker.internal");
}

async function dumpDatabase(databaseUrl: string, outDir: string) {
  const mounted = process.platform === "win32" ? outDir.replace(/\\/g, "/") : outDir;
  try {
    await execFileAsync(
      "docker",
      [
        "run", "--rm",
        "-v", `${mounted}:/out`,
        "postgres:18-alpine",
        "pg_dump", "--no-owner", "--no-privileges",
        "--dbname", dumpTargetUrl(databaseUrl),
        "--file", "/out/database.sql",
      ],
      { timeout: 10 * 60 * 1000 }
    );
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.message.split("\n").map((line) => line.trim()).find(Boolean)
        : "";
    throw new Error(
      `The database dump failed — is the database URL right and reachable? ${detail}`
    );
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

async function main() {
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
  await mkdir(path.join(outDir, "photos"), { recursive: true });

  // The readable records first (tiny files) — every piece's folder gets its
  // piece.txt even if its photos fail later.
  for (const file of plan.textFiles) {
    const destination = path.join(outDir, file.relativePath);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, file.content, "utf8");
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
      const url = originalUrl(entry.source);
      const destination = path.join(outDir, entry.relativePath);
      try {
        if (!url) throw new Error("photo storage not configured");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const bytes = Buffer.from(await response.arrayBuffer());
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination, bytes);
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
  await writeFile(path.join(outDir, "index.txt"), indexLines.join("\n"));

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
