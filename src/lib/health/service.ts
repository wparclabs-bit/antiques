import { prisma } from "@/lib/db";
import { isPhotoStorageConfigured } from "@/lib/photos/cloudinary";

// The public health report (file 06 §11): liveness facts only — no user
// data, no finance data. lastBackupAt comes from the newest BackupReport
// row: each backup run POSTs its manifest home (PR 13), so the platform
// reads platform-side truth. The PC's backups/ folder remains the PC-side
// truth and is never read here.
export type HealthReport = {
  status: "ok" | "degraded";
  db: "up" | "down";
  cloudinary: "configured" | "unset";
  lastBackupAt: string | null;
  items: Record<string, number>;
};

// The finishedAt of the most recently REPORTED backup — null when no
// backup has reported yet.
export async function latestBackupFinishedAt(): Promise<string | null> {
  const latest = await prisma.backupReport.findFirst({
    orderBy: { receivedAt: "desc" },
  });
  const manifest = latest?.manifest as { finishedAt?: string } | undefined;
  return manifest?.finishedAt ?? null;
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
    lastBackupAt: await latestBackupFinishedAt(),
    items,
  };
}
