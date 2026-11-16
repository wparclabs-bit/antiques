import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { upsertForwarderRate } from "@/lib/shipping/write-service";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// PUT /api/v1/forwarder-rates — token + settings:write (Phase 4, PR 4.4;
// file 03 §4 row 27). One rate upserted by its natural key {forwarder,
// zone} — a pair the family has never recorded is created, one they have
// is edited. Idempotent by natural key, so no Idempotency-Key (03 §8).

const RATE_FIELDS = [
  "forwarder",
  "zone",
  "basis",
  "rateIdr",
  "maxKgPerPiece",
  "volumetricDivisor",
  "insurancePercent",
  "insuranceMinimumIdr",
  "transitNote",
] as const;

export async function PUT(request: Request) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const parsed = await parseJsonBody(request, { allowed: RATE_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const rate = await upsertForwarderRate(
      { kind: "token", row: principal.token },
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    return new Response(JSON.stringify(rate), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-request-id": requestId },
    });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
