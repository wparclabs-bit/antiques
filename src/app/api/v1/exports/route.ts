import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { buildItemsExport, EXPORT_MAX_ITEMS } from "@/lib/export/api-export";
import { problemResponse } from "@/lib/api/problem";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// POST /api/v1/exports — token + export:run (Phase 4, PR 4.4; file 03 §4
// row 35). One ZIP per call, built synchronously like the cockpit's
// download buttons (≤25 pieces; a 50 s soft deadline answers 504 asking
// for fewer). NOT idempotent by key — repeated calls rebuild the archive
// (04's own description), so the route takes no Idempotency-Key.

const EXPORT_FIELDS = ["kind", "itemIds"] as const;

// The bundle is built item-by-item: Cloudinary downloads + the zip must
// fit inside Hobby's 60 s ceiling (the runtime segment config the doc
// also names is illegal under cacheComponents — see the photos route).
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const parsed = await parseJsonBody(request, { allowed: EXPORT_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const bundle = await buildItemsExport(
      { kind: "token", row: principal.token },
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    if (!bundle) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "Nothing exportable in that selection.",
        detail: `Every piece was a draft, photo-less, or unknown — ${EXPORT_MAX_ITEMS} ids max per call.`,
        instance: "/api/v1/exports",
      }, requestId);
    }
    return new Response(new Uint8Array(bundle.bytes), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${bundle.filename}"`,
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
