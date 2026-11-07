import { createHash } from "node:crypto";

// Weak ETags derived from the RETURNED data (file 03 §10): page rows, a
// row's updatedAt — never an aggregate query. Callers compare
// If-None-Match against this value and answer 304.
export function weakEtag(value: unknown): string {
  return `W/"${createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 32)}"`;
}

export function etagMatches(request: Request, etag: string): boolean {
  return request.headers.get("if-none-match") === etag;
}
