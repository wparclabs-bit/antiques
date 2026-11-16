// The flat export (Owner request, 2026-11-16): one folder holding every
// backup photo and text record, each file named after the piece's readable
// Indonesian title — the first line of its .txt record — plus the photo's
// position number, so the family can browse or share the whole collection
// without the per-piece folder tree. Pure mapping, like the backup plan:
// scripts/export-flat.ts walks the backup folder, reads the records, and
// copies the bytes; this module decides the names.

export type FlatSourcePiece = {
  // The backup's per-piece folder name — the piece's slug. Also the
  // fallback base name when a record is missing its first line.
  folder: string;
  // The file names inside that folder (the backup writes exactly three
  // shapes: <folder>.txt, <folder>-<position>.<format>, and — when the
  // piece has a certificate scan — <folder>-certificate.<format>).
  files: string[];
  // The record's first line, the piece's main (Indonesian) name. null when
  // the record file is missing.
  title: string | null;
};

export type FlatFile = {
  // Where the bytes live inside the backup's photos/ folder.
  source: string;
  // The flat destination file name.
  name: string;
};

export type FlatExportPlan = {
  files: FlatFile[];
  notes: string[];
};

// Windows forbids \ / : * ? " < > | in file names, and control characters
// are invisible trouble everywhere. Each becomes a space — an Indonesian
// title that happens to carry one still reads naturally afterwards — runs
// of whitespace collapse, trailing dots and spaces go (Windows silently
// strips them), and the title is capped so long piece names keep the
// export path short.
const UNSAFE = /[/\\:*?"<>|\u0000-\u001f]/g;
const TITLE_CAP = 80;

export function flatTitle(raw: string): string {
  return raw
    .replace(UNSAFE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "")
    .trim()
    .slice(0, TITLE_CAP)
    .trim();
}

export function buildFlatExport(pieces: FlatSourcePiece[]): FlatExportPlan {
  const files: FlatFile[] = [];
  const notes: string[] = [];
  const usedBases = new Set<string>();

  for (const item of pieces) {
    const cleaned = item.title ? flatTitle(item.title) : "";
    let base = cleaned || flatTitle(item.folder);
    if (!cleaned) {
      notes.push(
        `${item.folder}: the record has no readable first line — files use "${base}"`
      );
    }

    // Two pieces may share a title (a slug never renames, a record does).
    // The second occurrence gets the Explorer-style (2) on every file.
    let candidate = base;
    let seen = 1;
    while (usedBases.has(candidate)) {
      seen += 1;
      candidate = `${base} (${seen})`;
    }
    if (candidate !== base) {
      notes.push(
        `${item.folder}: a previous piece is also named "${base}" — this one's files use "${candidate}"`
      );
    }
    usedBases.add(candidate);
    base = candidate;

    // The backup's three file shapes map onto the title; anything else is
    // skipped loudly rather than guessed at. Photo position numbers and
    // extensions ride along unchanged.
    const photo = new RegExp(`^${item.folder}-(\\d+)\\.([A-Za-z0-9]+)$`);
    const certificate = new RegExp(`^${item.folder}-certificate\\.([A-Za-z0-9]+)$`);
    for (const file of item.files) {
      let name: string | null = null;
      if (file === `${item.folder}.txt`) {
        name = `${base}.txt`;
      } else {
        const cert = file.match(certificate);
        if (cert) {
          name = `${base}-certificate.${cert[1]}`;
        } else {
          const image = file.match(photo);
          if (image) name = `${base}-${image[1]}.${image[2]}`;
        }
      }
      if (name === null) {
        notes.push(
          `${item.folder}/${file}: not a backup record, photo, or certificate — skipped`
        );
        continue;
      }
      files.push({ source: `${item.folder}/${file}`, name });
    }
  }

  return { files, notes };
}
