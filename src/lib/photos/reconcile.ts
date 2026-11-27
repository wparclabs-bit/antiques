import { prisma } from "@/lib/db";
import {
  buildOrphanReport,
  destroyCloudinaryResource,
  listCloudinaryResources,
  type CloudinaryResource,
} from "./cloudinary";

// Phase 5 step 4 (.scratch/phase-5/issues/04): the orphan reconciliation.
// A scan compares what Cloudinary actually stores under the app's folders
// against what the database accounts for (photo rows, the showcase hero,
// SKBCB certificate scans). The leftover set is proposed to the Owner in
// Settings → Maintenance; destruction is a separate, typed-count-confirmed
// action that never runs by itself.

const WATCHED_FOLDERS = [
  "antiques/items",
  "antiques/showcase",
  "antiques/certificates",
];

// Every publicId the database knows about — the never-delete set.
export async function collectKnownPublicIds(): Promise<string[]> {
  const [photos, heroes, scans] = await Promise.all([
    prisma.photo.findMany({ select: { publicId: true } }),
    prisma.showcaseSetting.findMany({ select: { heroImagePublicId: true } }),
    prisma.item.findMany({
      where: { skbcbScanPublicId: { not: null } },
      select: { skbcbScanPublicId: true },
    }),
  ]);
  return [
    ...photos.map((p) => p.publicId),
    ...heroes
      .map((h) => h.heroImagePublicId)
      .filter((id): id is string => id !== null),
    ...scans
      .map((s) => s.skbcbScanPublicId)
      .filter((id): id is string => id !== null),
  ];
}

export type OrphanScan = {
  scannedAt: Date;
  orphans: CloudinaryResource[];
  // Database rows whose file is already gone from storage — informational
  // only: the row is stale, not an orphan, and deleting is not this scan's
  // business.
  missingFromStorage: string[];
};

export async function scanOrphans(): Promise<OrphanScan> {
  const knownIds = await collectKnownPublicIds();
  const folderListings = await Promise.all(
    WATCHED_FOLDERS.map((folder) => listCloudinaryResources(folder))
  );
  const storage = folderListings.flat();
  const report = buildOrphanReport(
    knownIds,
    storage.map((r) => r.publicId)
  );
  const byId = new Map(storage.map((r) => [r.publicId, r]));
  return {
    scannedAt: new Date(),
    orphans: report.unreferenced.map((id) => byId.get(id)!),
    missingFromStorage: report.missingFromStorage,
  };
}

export type DestroyVerdict = {
  destroyed: string[];
  failed: { publicId: string; reason: string }[];
};

// Destroys exactly the given publicIds, skipping anything the database
// knows about even if the form lied (the belt-and-braces guard), and
// writing one USER-actor audit row per destroyed file.
export async function destroyOrphans(
  actorId: string,
  publicIds: string[]
): Promise<DestroyVerdict> {
  const known = new Set(await collectKnownPublicIds());
  const verdict: DestroyVerdict = { destroyed: [], failed: [] };
  for (const publicId of publicIds) {
    if (known.has(publicId)) continue;
    try {
      await destroyCloudinaryResource(publicId);
      verdict.destroyed.push(publicId);
      await prisma.auditEvent.create({
        data: {
          actorType: "USER",
          actorId,
          action: "photos.orphan.destroy",
          resource: `Cloudinary:${publicId}`,
        },
      });
    } catch (error) {
      verdict.failed.push({
        publicId,
        reason: error instanceof Error ? error.message : "unknown error",
      });
    }
  }
  return verdict;
}
