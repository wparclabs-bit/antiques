import "dotenv/config";
// Phase 5 step 4's read-only half, runnable on a family PC: the same scan
// the Settings → Maintenance card performs, printed to the terminal.
// DATABASE_URL (Neon) comes from the environment; Cloudinary keys from .env.
// NEVER destructive — destruction lives in the cockpit's typed-count flow.
import { scanOrphans } from "../src/lib/photos/reconcile";

async function main() {
  const scan = await scanOrphans();

  console.log(`Scan finished at ${scan.scannedAt.toISOString()}`);
  console.log(`  Orphan files (in Cloudinary, unknown to the database): ${scan.orphans.length}`);
  for (const orphan of scan.orphans) {
    console.log(`    ${orphan.publicId}  (${orphan.format}, ${(orphan.bytes / 1024).toFixed(0)} KB, uploaded ${orphan.uploadedAt.toISOString().slice(0, 10)})`);
  }
  console.log(`  Stale database rows (the file is already gone): ${scan.missingFromStorage.length}`);
  for (const id of scan.missingFromStorage) {
    console.log(`    ${id}`);
  }
  if (scan.orphans.length === 0 && scan.missingFromStorage.length === 0) {
    console.log("  Clean — every stored file belongs to a record.");
  }
  console.log("\nRead-only scan. Deleting orphans happens in the cockpit:");
  console.log("Settings → Maintenance → type the exact count to confirm.");
}

main().catch((error) => {
  console.error("The scan failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
