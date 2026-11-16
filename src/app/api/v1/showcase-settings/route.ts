import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { updateShowcaseProfile } from "@/lib/showcase/write-service";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// PUT /api/v1/showcase-settings — token + settings:write (Phase 4, PR
// 4.4; file 03 §4 row 31). Replaces the collection identity — the same
// upsert + cache revalidation the Settings form runs, so a scripted
// rename reaches the public Showcase. Naturally idempotent (singleton
// replace), so no Idempotency-Key. The hero stays a cockpit upload.

const SHOWCASE_FIELDS = [
  "collectionName",
  "tagline",
  "collectionNameAlt",
  "taglineAlt",
  "whatsappNumber",
] as const;

export async function PUT(request: Request) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const parsed = await parseJsonBody(request, { allowed: SHOWCASE_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const profile = await updateShowcaseProfile(
      { kind: "token", row: principal.token },
      parsed.body,
      { requestId, ip: clientIp(request) }
    );
    return new Response(JSON.stringify(profile), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-request-id": requestId },
    });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
