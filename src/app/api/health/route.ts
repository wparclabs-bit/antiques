import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getRequestId } from "@/lib/request-id";
import { getHealth } from "@/lib/health/service";

// The public health endpoint (file 06 §11): never cached — a health check
// that serves a cached "up" lies. connection() is the cacheComponents-era
// dynamic boundary (the dynamic export is not compatible with it).
//
// Ticket .scratch/phase-2/issues/01: the anonymous payload is the minimum
// the uptime pinger needs — { status, db, cloudinary }. The operational
// facts (lastBackupAt, item counts by state) are cockpit-only: a signed-in
// family login receives the full report.
export async function GET() {
  await connection();
  const requestId = await getRequestId();
  const session = await getSessionUser();
  const report = await getHealth();
  const body = session
    ? report
    : {
        status: report.status,
        db: report.db,
        cloudinary: report.cloudinary,
      };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-request-id": requestId,
    },
  });
}
