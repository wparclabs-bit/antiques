import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { bindLogger } from "@/lib/logger";
import { getRequestId } from "@/lib/request-id";
import { buildOrphanReport, listStoredPublicIds } from "@/lib/photos/cloudinary";
import { latestBackupFinishedAt } from "@/lib/health/service";

// The daily maintenance cron (file 07 §5). Vercel Cron sends
// Authorization: Bearer <CRON_SECRET>; manual calls may use the same
// header. 401 without the exact secret.


const BACKUP_STALE_AFTER_MS = 36 * 60 * 60 * 1000;

export async function GET(request: Request) {
  await connection();
  const requestId = await getRequestId();
  const log = bindLogger("cron", requestId);

  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  if (!expected || provided !== `Bearer ${expected}`) {
    log.warn("cron.unauthorized");
    return new Response("Unauthorized.", { status: 401 });
  }

  // 1. Session hygiene: expired rows out, nothing else.
  const purgedSessions = await prisma.session.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  // 1b. Idempotency keys (Phase 4, file 03 §8): expired claims out — the
  // daily purge is the reason the table carries the expiresAt index.
  const purgedIdempotencyKeys = await prisma.apiIdempotencyKey.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  // 2. Backup staleness. Manifests live on the family PC — on the hosting
  // platform lastBackupAt is null and staleness is unknown (not a false
  // alarm). The PC-side backup command carries the local check.
  const lastBackupAt = await latestBackupFinishedAt();
  const backupStale =
    lastBackupAt === null
      ? null
      : Date.now() - Date.parse(lastBackupAt) > BACKUP_STALE_AFTER_MS;
  if (backupStale) {
    log.warn("cron.backupStale", { lastBackupAt });
  }

  // 3. Cloudinary orphan dry-run: list-only, never delete. Deletion is a
  // separate human-approved step (Phase 5) that does not exist yet.
  const stored = await listStoredPublicIds();
  let orphans: { missingFromStorage: string[]; unreferenced: string[] } | null = null;
  if (stored !== null) {
    const [photos, hero, settings] = await Promise.all([
      prisma.photo.findMany({ select: { publicId: true } }),
      prisma.showcaseSetting.findUnique({
        where: { id: "main" },
        select: { heroImagePublicId: true },
      }),
      prisma.item.findMany({
        where: { skbcbScanPublicId: { not: null } },
        select: { skbcbScanPublicId: true },
      }),
    ]);
    const dbIds = [
      ...photos.map((row) => row.publicId),
      ...(hero?.heroImagePublicId ? [hero.heroImagePublicId] : []),
      ...settings
        .map((row) => row.skbcbScanPublicId)
        .filter((id): id is string => id !== null),
    ];
    orphans = buildOrphanReport(dbIds, stored);
    if (orphans.missingFromStorage.length > 0 || orphans.unreferenced.length > 0) {
      log.warn("cron.orphansFound", { ...orphans });
    }
  }

  return Response.json(
    {
      ok: true,
      purgedSessions: purgedSessions.count,
      purgedIdempotencyKeys: purgedIdempotencyKeys.count,
      backup: { lastBackupAt, stale: backupStale },
      orphans,
    },
    { headers: { "cache-control": "no-store" } }
  );
}
