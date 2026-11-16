import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { removeComparableEvidence } from "@/lib/valuation/write-service";
import { problemResponse } from "@/lib/api/problem";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// DELETE /api/v1/comparables/{id} — token + catalog:write AND finance:read
// (Phase 4, PR 4.3; file 03 §4 row 15). Evidence is family finance: the
// scope pairing is enforced in the use-case.

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  try {
    const result = await removeComparableEvidence(
      { kind: "token", row: principal.token },
      id,
      { requestId, ip: clientIp(request) }
    );
    if (!result) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such comparable.",
        instance: `/api/v1/comparables/${id}`,
      }, requestId);
    }
    return new Response(JSON.stringify({ deleted: true, id }), {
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
