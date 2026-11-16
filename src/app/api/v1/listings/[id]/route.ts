import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { updateListingOffer } from "@/lib/listings/write-service";
import { problemResponse } from "@/lib/api/problem";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// PATCH /api/v1/listings/{id} — token + catalog:write (Phase 4, PR 4.3;
// file 03 §4 row 20). A PLANNED listing's price may change; a live one may
// not. Status moves: PLANNED→ACTIVE→ENDED, activation gate-checked — an
// international activation hits the export gate (409 GATE_EXPORT_BLOCKED).
// No Idempotency-Key (03 §8 covers unsafe POSTs).

const LISTING_PATCH_FIELDS = ["amount", "currency", "to"] as const;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  const parsed = await parseJsonBody(request, { allowed: LISTING_PATCH_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const listing = await updateListingOffer(
      { kind: "token", row: principal.token },
      id,
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    if (!listing) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such listing.",
        instance: `/api/v1/listings/${id}`,
      }, requestId);
    }
    return new Response(JSON.stringify(listing), {
      status: 200,
      headers: {
        "content-type": "application/json",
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
