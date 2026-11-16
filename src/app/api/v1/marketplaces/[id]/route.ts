import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { updateMarketplaceChannel } from "@/lib/shipping/write-service";
import { problemResponse } from "@/lib/api/problem";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// PATCH /api/v1/marketplaces/{id} — token + settings:write (Phase 4, PR
// 4.4; file 03 §4 row 25). The fee is the row's live field; the name can
// change; the REGION never (it decides the listing currency rule and is
// set once — the wire offers no way to touch it).

const MARKETPLACE_PATCH_FIELDS = ["name", "feePercent"] as const;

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

  const parsed = await parseJsonBody(request, { allowed: MARKETPLACE_PATCH_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const marketplace = await updateMarketplaceChannel(
      { kind: "token", row: principal.token },
      id,
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    if (!marketplace) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such marketplace.",
        instance: `/api/v1/marketplaces/${id}`,
      }, requestId);
    }
    return new Response(JSON.stringify(marketplace), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-request-id": requestId },
    });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
