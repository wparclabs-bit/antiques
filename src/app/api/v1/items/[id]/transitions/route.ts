import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { transitionItemState } from "@/lib/lifecycle/write-service";
import { problemResponse } from "@/lib/api/problem";
import { weakEtag } from "@/lib/api/etag";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { claimIdempotencyKey, replayResponse, requestFingerprint, resolveIdempotencyKey } from "@/lib/api/idempotency";
import { problemForThrown } from "@/lib/api/error-mapping";

// POST /api/v1/items/{id}/transitions — token + catalog:write (Phase 4,
// PR 4.3; file 03 §4 row 12). Body {target}: CATALOGED routes through the
// completeness gate, LISTED/RESERVED/SHIPPED through the one-successor
// machine; a gate refusal is 409 GATE_EXPORT_BLOCKED with the family's
// message. Optional Idempotency-Key (03 §8).

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal, tokenHash } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  const parsed = await parseJsonBody(request, { allowed: ["target"] });
  if (!parsed.ok) return parsed.response;

  const target = typeof parsed.body.target === "string" ? parsed.body.target : "";
  if (!target) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "Send the state to enter.",
      detail: "target: one of CATALOGED, LISTED, RESERVED, SHIPPED.",
    }, requestId);
  }

  const key = request.headers.get("idempotency-key");
  const claim = await claimIdempotencyKey({
    tokenHash,
    request,
    requestHash: requestFingerprint(`/api/v1/items/${id}/transitions`, parsed.body),
    requestId,
  });
  if (claim.kind === "replay") return replayResponse(claim, requestId);
  if (claim.kind === "conflict") return claim.response;

  try {
    const item = await transitionItemState(
      { kind: "token", row: principal.token },
      id,
      target,
      { requestId, ip: clientIp(request) }
    );
    if (!item) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/transitions`,
      }, requestId);
    }
    const body = JSON.stringify(item);
    if (claim.kind === "claimed" && key) {
      await resolveIdempotencyKey({ tokenHash, key, status: 200, body });
    }
    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "application/json",
        etag: weakEtag({ updatedAt: item.updatedAt }),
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
