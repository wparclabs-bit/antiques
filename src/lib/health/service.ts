import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { isPhotoStorageConfigured } from "@/lib/photos/cloudinary";

// The public health report (file 06 §11): liveness facts only — no user
// data, no finance data. lastBackupAt reads the newest manifest from the
// local backups/ folder: manifests live where backups live (the family
// PC), so on the hosting platform this is null by design until a backup
// state row exists (noted deviation, Phase 2 PR 7).
export type HealthReport = {
  status: "ok" | "degraded";
  db: "up" | "down";
  cloudinary: "configured" | "unset";
  lastBackupAt: string | null;
  items: Record<string, number>;
};

export function readLastBackupAt(
  base = path.join(process.cwd(), "backups")
): string | null {
  try {
    const folders = readdirSync(base)
      .filter((name) => /^\d{4}-\d{2}-\d{2}-\d{2}$/.test(name))
      .sort()
      .reverse();
    for (const folder of folders) {
      const manifestPath = path.join(base, folder, "manifest.json");
      if (existsSync(manifestPath)) {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
          finishedAt?: string;
        };
        return manifest.finishedAt ?? null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function getHealth(): Promise<HealthReport> {
  let db: "up" | "down" = "down";
  let items: Record<string, number> = {};
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "up";
    const groups = await prisma.item.groupBy({
      by: ["state"],
      _count: { _all: true },
    });
    items = Object.fromEntries(
      groups.map((group) => [group.state, group._count._all])
    );
  } catch {
    db = "down";
  }
  return {
    status: db === "up" ? "ok" : "degraded",
    db,
    cloudinary: isPhotoStorageConfigured() ? "configured" : "unset",
    lastBackupAt: readLastBackupAt(),
    items,
  };
}
