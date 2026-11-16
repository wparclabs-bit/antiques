import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { createMarketplace } from "@/lib/shipping/write-service";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { claimIdempotencyKey, replayResponse, requestFingerprint, resolveIdempotencyKey } from "@/lib/api/idempotency";
import { problemForThrown } from "@/lib/api/error-mapping";

// POST /api/v1/marketplaces — token + settings:write (Phase 4, PR 4.4;
// file 03 §4 row 24). Optional Idempotency-Key (03 §8).

const MARKETPLACE_FIELDS = ["name", "region", "feePercent"] as const;

export async function POST(request: Request) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal, tokenHash } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const parsed = await parseJsonBody(request, { allowed: MARKETPLACE_FIELDS });
  if (!parsed.ok) return parsed.response;

  const key = request.headers.get("idempotency-key");
  const claim = await claimIdempotencyKey({
    tokenHash,
    request,
    requestHash: requestFingerprint("/api/v1/marketplaces", parsed.body),
    requestId,
  });
  if (claim.kind === "replay") return replayResponse(claim, requestId);
  if (claim.kind === "conflict") return claim.response;

  try {
    const marketplace = await createMarketplace(
      { kind: "token", row: principal.token },
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    const body = JSON.stringify(marketplace);
    if (claim.kind === "claimed" && key) {
      await resolveIdempotencyKey({ tokenHash, key, status: 201, body });
    }
    return new Response(body, {
      status: 201,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-request-id": requestId },
    });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
