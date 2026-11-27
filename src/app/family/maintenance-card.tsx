"use client";

import { useActionState, useState } from "react";
import {
  destroyOrphanPhotosAction,
  scanOrphanPhotosAction,
  type OrphanDestroyState,
  type OrphanScanState,
} from "@/lib/photos/actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Phase 5 step 4 (.scratch/phase-5/issues/04): the Settings → Maintenance
// card. Scan is read-only; the delete is the human-confirmed step — the
// Owner types the exact number of files, and the use-case skips anything
// the database still knows about. Nothing here ever runs on its own.
const ORPHAN_SCAN_IDLE_STATE: OrphanScanState = { error: null, report: null };
const ORPHAN_DESTROY_IDLE_STATE: OrphanDestroyState = {
  error: null,
  message: null,
  destroyed: null,
  failed: null,
};

export function MaintenanceCard() {
  const [scanState, scanAction, scanPending] = useActionState(
    scanOrphanPhotosAction,
    ORPHAN_SCAN_IDLE_STATE
  );
  const [destroyState, destroyAction, destroyPending] = useActionState(
    destroyOrphanPhotosAction,
    ORPHAN_DESTROY_IDLE_STATE
  );
  const [typedCount, setTypedCount] = useState("");

  const orphans = scanState.report?.orphans ?? [];
  const idsJson = JSON.stringify(orphans.map((o) => o.publicId));
  const cleared =
    destroyState.destroyed !== null && destroyState.failed?.length === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Maintenance</CardTitle>
        <CardDescription>
          Find Cloudinary files the database no longer knows about — leftovers
          from interrupted deletes or manual uploads. Scanning is read-only;
          deleting asks for the exact count, and the database&apos;s own files
          are always skipped.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form action={scanAction}>
          <Button type="submit" variant="outline" disabled={scanPending} className="self-start">
            {scanPending ? "Scanning…" : "Scan for orphan files"}
          </Button>
        </form>

        {scanState.error ? (
          <p role="alert" className="text-sm text-destructive">
            {scanState.error}
          </p>
        ) : null}

        {scanState.report ? (
          <>
            {cleared ? (
              <p role="status" className="text-sm text-emerald-600">
                {destroyState.message} Scan again to confirm the folder is clean.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {orphans.length === 0
                  ? "Clean — every stored file belongs to a record."
                  : `${orphans.length} orphan file${orphans.length === 1 ? "" : "s"} found.`}
                {scanState.report.missingFromStorage.length > 0
                  ? ` (${scanState.report.missingFromStorage.length} database rows point at missing files — those rows are stale, not orphans.)`
                  : ""}
              </p>
            )}

            {orphans.length > 0 && !cleared ? (
              <ul className="flex flex-col gap-1 font-mono text-xs text-muted-foreground">
                {orphans.map((o) => (
                  <li key={o.publicId}>
                    {o.publicId} — {(o.bytes / 1024).toFixed(0)} KB
                  </li>
                ))}
              </ul>
            ) : null}

            {orphans.length > 0 && !cleared ? (
              <form action={destroyAction} className="flex flex-col gap-3">
                <input type="hidden" name="ids" value={idsJson} />
                <div className="flex flex-col gap-2">
                  <Label htmlFor="orphan-count">
                    Type {orphans.length} to confirm deleting {orphans.length === 1 ? "this file" : "these files"}
                  </Label>
                  <Input
                    id="orphan-count"
                    name="count"
                    inputMode="numeric"
                    value={typedCount}
                    onChange={(e) => setTypedCount(e.target.value)}
                    required
                  />
                </div>
                {destroyState.error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {destroyState.error}
                  </p>
                ) : null}
                {destroyState.failed && destroyState.failed.length > 0 ? (
                  <div>
                    <p className="text-sm text-amber-600">
                      {destroyState.failed.length} failed:
                    </p>
                    <ul className="flex flex-col gap-1 font-mono text-xs text-muted-foreground">
                      {destroyState.failed.map((f) => (
                        <li key={f.publicId}>
                          {f.publicId} — {f.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <Button type="submit" variant="destructive" disabled={destroyPending} className="self-start">
                  {destroyPending ? "Deleting…" : "Delete the listed files"}
                </Button>
              </form>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
