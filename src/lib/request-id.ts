import { randomUUID } from "node:crypto";
import { headers } from "next/headers";

// The request's correlation id (file 06 §2): proxy.ts generates it at the
// edge (x-vercel-id when present, else a uuid), writes it into the request
// headers, and echoes it as the X-Request-Id response header — so a family
// report pins the exact log line. Every server-side caller reads the same
// value here. Outside a request scope (the backup script) use crypto
// directly; this helper is request-scoped by nature.
export async function getRequestId(): Promise<string> {
  const bag = await headers();
  return (
    bag.get("x-request-id") ??
    bag.get("x-vercel-id") ??
    randomUUID()
  );
}
