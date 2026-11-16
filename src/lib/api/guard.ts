import { parseBearerToken, tokenPrincipal, type ApiPrincipal } from "@/lib/auth/api-auth";
import { problemResponse } from "@/lib/api/problem";
import { getRequestId } from "@/lib/request-id";

// The shared route guard (Phase 4, PR 4.1). Every v1 route repeated the
// same 15-line 401 preamble; this is that preamble, extracted once. The
// two 401 shapes are the ones Phase 3 shipped — the contract/error suites
// pin them, so a rewording here breaks tests before it breaks consumers.

export type ApiAuth =
  | { ok: true; requestId: string; principal: ApiPrincipal }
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

  return { ok: true, requestId, principal };
}
