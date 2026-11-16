import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { ForbiddenError } from "@/lib/auth/errors";
import { listComparables, type Principal } from "@/lib/valuation/service";
import { problemResponse } from "@/lib/api/problem";
import { connection } from "next/server";
import { addComparableEvidence } from "@/lib/valuation/write-service";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { claimIdempotencyKey, replayResponse, requestFingerprint, resolveIdempotencyKey } from "@/lib/api/idempotency";
import { problemForThrown } from "@/lib/api/error-mapping";

// GET /api/v1/items/{id}/comparables — finance:read (file 15 §1 slice 2).
// Unknown item → 404; missing scope → 403; empty evidence list → 200 [].


export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const { id } = await params;

  try {
    const principalRow: Principal = { kind: "token", row: principal.token };
    const comparables = await listComparables(principalRow, id);
    if (comparables === null) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/comparables`,
      }, requestId);
    }

    return new Response(JSON.stringify({ data: comparables }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return problemResponse(request, {
        status: 403,
        code: "FORBIDDEN",
        title: "This token lacks the required scope.",
        detail: error.message,
      }, requestId);
    }
    throw error;
  }
}

// POST /api/v1/items/{id}/comparables — token + catalog:write AND
// finance:read (Phase 4, PR 4.3; file 03 §4 row 14). Sold-price evidence,
// the confidential class: the whole body is finance, so the scope pairing
// is enforced in the use-case. Optional Idempotency-Key (03 §8).
const COMPARABLE_FIELDS = ["source", "url", "soldOn", "amount", "currency", "notes"] as const;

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

  const parsed = await parseJsonBody(request, { allowed: COMPARABLE_FIELDS });
  if (!parsed.ok) return parsed.response;

  const key = request.headers.get("idempotency-key");
  const claim = await claimIdempotencyKey({
    tokenHash,
    request,
    requestHash: requestFingerprint(`/api/v1/items/${id}/comparables`, parsed.body),
    requestId,
  });
  if (claim.kind === "replay") return replayResponse(claim, requestId);
  if (claim.kind === "conflict") return claim.response;

  try {
    const comparable = await addComparableEvidence(
      { kind: "token", row: principal.token },
      id,
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    if (!comparable) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/comparables`,
      }, requestId);
    }
    const body = JSON.stringify(comparable);
    if (claim.kind === "claimed" && key) {
      await resolveIdempotencyKey({ tokenHash, key, status: 201, body });
    }
    return new Response(body, {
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
