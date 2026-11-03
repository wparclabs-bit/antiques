import { slugItem } from "@/lib/export/slug";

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
};

export type BackupEntry = {
  source: BackupImageRow;
  relativePath: string;
};

export type BackupPlan = {
  // The run's dated folder under backups/ — one per run, so old backups
  // are never overwritten (Owner decision, 2026-11-04).
  dateFolder: string;
  entries: BackupEntry[];
  indexLines: string[];
};

function dateFolderFor(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function buildBackupPlan(
  items: BackupItemRow[],
  hero: BackupImageRow | null,
  now: Date = new Date()
): BackupPlan {
  const dateFolder = dateFolderFor(now);
  const entries: BackupEntry[] = [];
  const indexLines = [
    `Antiques backup ${dateFolder}`,
    "",
    "database.sql — the full production database (standard SQL; restores into any Postgres).",
    "",
    "Photos, one folder per piece:",
  ];

  for (const item of items) {
    const folder = item.slug ?? slugItem(item.name);
    const ordered = [...item.photos].sort((a, b) => a.position - b.position);
    for (const [index, photo] of ordered.entries()) {
      entries.push({
        source: { publicId: photo.publicId, format: photo.format },
        relativePath: `photos/${folder}/photo-${index + 1}.${photo.format}`,
      });
    }
    if (item.certificateScan) {
      entries.push({
        source: item.certificateScan,
        relativePath: `photos/${folder}/certificate-scan.${item.certificateScan.format}`,
      });
    }
    indexLines.push(
      `  ${folder} — ${item.name} (${ordered.length} photo${ordered.length === 1 ? "" : "s"})`
    );
  }

  if (hero) {
    entries.push({ source: hero, relativePath: `photos/_showcase/hero.${hero.format}` });
    indexLines.push("  _showcase — the Showcase hero image");
  }

  return { dateFolder, entries, indexLines };
}
