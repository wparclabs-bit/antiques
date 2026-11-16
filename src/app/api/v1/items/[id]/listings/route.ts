import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { ForbiddenError } from "@/lib/auth/errors";
import { listItemListings, type Principal } from "@/lib/listings/service";
import { problemResponse } from "@/lib/api/problem";
import { connection } from "next/server";
import { recordListingOffer } from "@/lib/listings/write-service";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { claimIdempotencyKey, replayResponse, requestFingerprint, resolveIdempotencyKey } from "@/lib/api/idempotency";
import { problemForThrown } from "@/lib/api/error-mapping";

// GET /api/v1/items/{id}/listings — catalog:read (file 15 §1 slice 2).
// The flat offer list; the floor mathematics stay in the cockpit view.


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
    const listings = await listItemListings(principalRow, id);
    if (listings === null) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/listings`,
      }, requestId);
    }

    return new Response(JSON.stringify({ data: listings }), {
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

// POST /api/v1/items/{id}/listings — token + catalog:write (Phase 4, PR
// 4.3; file 03 §4 row 19). The marketplace's currency rule applies: IDR
// domestic, the FX setting's currency international. Optional
// Idempotency-Key (03 §8).
const LISTING_FIELDS = ["marketplaceId", "amount", "currency"] as const;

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

  const parsed = await parseJsonBody(request, { allowed: LISTING_FIELDS });
  if (!parsed.ok) return parsed.response;

  const key = request.headers.get("idempotency-key");
  const claim = await claimIdempotencyKey({
    tokenHash,
    request,
    requestHash: requestFingerprint(`/api/v1/items/${id}/listings`, parsed.body),
    requestId,
  });
  if (claim.kind === "replay") return replayResponse(claim, requestId);
  if (claim.kind === "conflict") return claim.response;

  try {
    const listing = await recordListingOffer(
      { kind: "token", row: principal.token },
      id,
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    if (!listing) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/listings`,
      }, requestId);
    }
    const body = JSON.stringify(listing);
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
