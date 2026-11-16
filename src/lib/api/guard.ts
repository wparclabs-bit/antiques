import { hashApiToken, parseBearerToken, tokenPrincipal, type ApiPrincipal } from "@/lib/auth/api-auth";
import { problemResponse } from "@/lib/api/problem";
import { getRequestId } from "@/lib/request-id";

// The shared route guard (Phase 4, PR 4.1). Every v1 route repeated the
// same 15-line 401 preamble; this is that preamble, extracted once. The
// two 401 shapes are the ones Phase 3 shipped — the contract/error suites
// pin them, so a rewording here breaks tests before it breaks consumers.
// PR 4.2 adds tokenHash to the success branch: idempotency keys are
// claimed per token hash (file 03 §8), and the guard is where the
// plaintext token still exists.

export type ApiAuth =
  | { ok: true; requestId: string; principal: ApiPrincipal; tokenHash: string }
  | { ok: false; response: Response };

export async function requireApiPrincipal(request: Request): Promise<ApiAuth> {
  const requestId = await getRequestId();

  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) {
    return {
      ok: false,
      response: problemResponse(request, {
        status: 401,
        code: "UNAUTHENTICATED",
        title: "Sign in with a bearer token.",
      }, requestId),
    };
  }

  const principal = await tokenPrincipal(token);
  if (!principal) {
    return {
      ok: false,
      response: problemResponse(request, {
        status: 401,
        code: "UNAUTHENTICATED",
        title: "Unknown, revoked, or expired token.",
      }, requestId),
    };
  }

  return { ok: true, requestId, principal, tokenHash: hashApiToken(token) };
}

// The audit rows record where a write came from; on Vercel the edge proxy
// tells us in x-forwarded-for (leftmost = original client).
export function clientIp(request: Request): string | null {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}
