"use server";

import { requireOwner } from "@/lib/auth/session";
import { scanOrphans, destroyOrphans } from "./reconcile";

// Phase 5 step 4 (.scratch/phase-5/issues/04): the Settings → Maintenance
// card's two server actions. The scan is read-only (one Admin API listing
// per watched folder); the destroy is the human-confirmed step — the card
// makes the Owner type the exact number of files they are deleting, and
// the use-case skips any file the database still knows about.

export type OrphanScanState = {
  error: string | null;
  report: {
    orphans: { publicId: string; format: string; bytes: number; uploadedAt: string }[];
    missingFromStorage: string[];
    scannedAt: string;
  } | null;
};

// The idle-state objects live in the client card — a "use server" file may
// only export async functions (the build enforces it; see Phase 5 step 3).

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the useActionState wrapper's args; the scan step ignores both
export async function scanOrphanPhotosAction(_prevState: OrphanScanState, _formData: FormData): Promise<OrphanScanState> {
  await requireOwner();
  try {
    const scan = await scanOrphans();
    return {
      error: null,
      report: {
        orphans: scan.orphans.map((o) => ({
          publicId: o.publicId,
          format: o.format,
          bytes: o.bytes,
          uploadedAt: o.uploadedAt.toISOString(),
        })),
        missingFromStorage: scan.missingFromStorage,
        scannedAt: scan.scannedAt.toISOString(),
      },
    };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "The scan failed — try again.",
      report: null,
    };
  }
}

export type OrphanDestroyState = {
  error: string | null;
  message: string | null;
  destroyed: string[] | null;
  failed: { publicId: string; reason: string }[] | null;
};

// Module-local (an export would break the async-only rule).
const ORPHAN_DESTROY_IDLE_STATE: OrphanDestroyState = {
  error: null,
  message: null,
  destroyed: null,
  failed: null,
};

export async function destroyOrphanPhotosAction(
  _prevState: OrphanDestroyState,
  formData: FormData
): Promise<OrphanDestroyState> {
  const sessionUser = await requireOwner();

  let ids: string[] = [];
  try {
    const raw = JSON.parse(String(formData.get("ids") ?? "[]"));
    if (Array.isArray(raw)) ids = raw.map(String);
  } catch {
    return { ...ORPHAN_DESTROY_IDLE_STATE, error: "Scan again first." };
  }
  if (ids.length === 0) {
    return { ...ORPHAN_DESTROY_IDLE_STATE, error: "Scan again first — nothing is selected." };
  }

  // The typed count is the human confirmation: it must match exactly what
  // the scan listed, so a slip of the finger deletes nothing at all.
  const typedCount = Number(formData.get("count"));
  if (!Number.isInteger(typedCount) || typedCount !== ids.length) {
    return {
      ...ORPHAN_DESTROY_IDLE_STATE,
      error: `Type the exact number of files you are deleting — ${ids.length}.`,
    };
  }

  const verdict = await destroyOrphans(sessionUser.id, ids);
  if (verdict.failed.length > 0) {
    return {
      error: null,
      message: `Deleted ${verdict.destroyed.length}; ${verdict.failed.length} failed — see the list.`,
      destroyed: verdict.destroyed,
      failed: verdict.failed,
    };
  }
  return {
    error: null,
    message: `Deleted ${verdict.destroyed.length} orphan file${verdict.destroyed.length === 1 ? "" : "s"}.`,
    destroyed: verdict.destroyed,
    failed: [],
  };
}
