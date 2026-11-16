import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { recordItemSale } from "@/lib/sales/write-service";
import { problemResponse } from "@/lib/api/problem";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// PUT /api/v1/items/{id}/sale — token + catalog:write AND finance:read
// (Phase 4, PR 4.3; file 03 §4 row 22). The DB's itemId @unique is the
// idempotency mechanism — a second PUT is 409 CONFLICT_STATE, never a
// replay (03 §8), so this route takes no Idempotency-Key. The dealer-trip
// script's headline move.

const SALE_FIELDS = ["amount", "currency", "marketplaceId", "soldOn"] as const;

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  const parsed = await parseJsonBody(request, { allowed: SALE_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const sale = await recordItemSale(
      { kind: "token", row: principal.token },
      id,
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    if (!sale) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/sale`,
      }, requestId);
    }
    const { movedToSold, ...wire } = sale; void movedToSold;
    return new Response(JSON.stringify(wire), {
      status: 201,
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
