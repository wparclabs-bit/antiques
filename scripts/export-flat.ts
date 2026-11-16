// The flat export command (Owner request, 2026-11-16). Takes the newest
// backup under backups/ (or one named on the command line) and flattens it:
// every piece's photos and text record land in ONE folder, each file named
// after the piece's readable Indonesian title plus the photo's position
// number:
//
//   npm run export-flat                          — newest backup folder
//   npm run export-flat -- 2026-11-04-01         — a specific run
//
// It reads only — the backup folder is never touched — and writes
// exports/flat-<date-NN>/ (git-ignored, family-local like backups/). The
// _showcase hero is not a piece and stays out; no database or Docker is
// needed, everything comes from the backup itself.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { buildFlatExport, type FlatSourcePiece } from "../src/lib/export/flat";

// Backup folders are the planner's date-NN names (older runs may lack the
// sequence); a folder counts when its photos/ subfolder exists.
function newestBackupFolder(root: string): string | null {
  const candidates = readdirSync(root)
    .filter((name) => /^\d{4}-\d{2}-\d{2}(-\d+)?$/.test(name))
    .filter((name) => existsSync(path.join(root, name, "photos")))
    .sort();
  return candidates[candidates.length - 1] ?? null;
}

function main() {
  const backupsRoot = path.join(process.cwd(), "backups");
  if (!existsSync(backupsRoot)) {
    throw new Error(
      "No backups/ folder — run `npm run backup` first (the flat export flattens a backup)."
    );
  }

  const source = process.argv[2] ?? newestBackupFolder(backupsRoot);
  const photosRoot =
    source && existsSync(path.join(backupsRoot, source, "photos"))
      ? path.join(backupsRoot, source, "photos")
      : null;
  if (!source || !photosRoot) {
    throw new Error(
      `backups/${source ?? "<none>"} is not a backup folder with photos/ inside. ` +
        "Pass a run's folder name to pick one: npm run export-flat -- 2026-11-04-01"
    );
  }

  // Every subfolder of photos/ is a piece except the showcase hero. The
  // title is the record's first line — the piece's main (Indonesian) name.
  const pieces: FlatSourcePiece[] = readdirSync(photosRoot)
    .filter((name) => name !== "_showcase")
    .filter((name) => statSync(path.join(photosRoot, name)).isDirectory())
    .sort()
    .map((folder) => {
      const files = readdirSync(path.join(photosRoot, folder)).sort();
      const recordPath = path.join(photosRoot, folder, `${folder}.txt`);
      const title = existsSync(recordPath)
        ? readFileSync(recordPath, "utf8").split("\n")[0]
        : null;
      return { folder, files, title };
    });

  const plan = buildFlatExport(pieces);
  const outDir = path.join(process.cwd(), "exports", `flat-${source}`);
  mkdirSync(outDir, { recursive: true });
  for (const file of plan.files) {
    copyFileSync(path.join(photosRoot, file.source), path.join(outDir, file.name));
  }

  process.stdout.write(
    `Flat export written to exports/flat-${source}\n` +
      `  ${pieces.length} piece(s) → ${plan.files.length} file(s), every name from the piece's title\n`
  );
  for (const note of plan.notes) {
    process.stdout.write(`  note: ${note}\n`);
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
