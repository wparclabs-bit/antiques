import { connection } from "next/server";
import { getRequestId } from "@/lib/request-id";
import { getHealth } from "@/lib/health/service";

// The public health endpoint (file 06 §11): liveness facts, no sensitive
// data. Never cached — a health check that serves a cached "up" lies.
// connection() is the cacheComponents-era dynamic boundary (the dynamic
// export is not compatible with it).
export async function GET() {
  await connection();
  const requestId = await getRequestId();
  const report = await getHealth();
  return new Response(JSON.stringify(report), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-request-id": requestId,
    },
  });
}
