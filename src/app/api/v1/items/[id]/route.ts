import { parseBearerToken, tokenPrincipal } from "@/lib/auth/api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { getItem, type Principal } from "@/lib/catalog/service";
import { problemResponse } from "@/lib/api/problem";
import { etagMatches, weakEtag } from "@/lib/api/etag";
import { getRequestId } from "@/lib/request-id";

// GET /api/v1/items/{id} — token + catalog:read (file 15 §3.2). ETag from
// the row's updatedAt; 404 as problem+json.

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = await getRequestId();

  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) {
    return problemResponse(request, {
      status: 401,
      code: "UNAUTHENTICATED",
      title: "Sign in with a bearer token.",
    }, requestId);
  }
  const principal = await tokenPrincipal(token);
  if (!principal) {
    return problemResponse(request, {
      status: 401,
      code: "UNAUTHENTICATED",
      title: "Unknown, revoked, or expired token.",
    }, requestId);
  }

  const { id } = await params;

  try {
    const principalRow: Principal = { kind: "token", row: principal.token };
    const item = await getItem(principalRow, id);
    if (!item) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}`,
      }, requestId);
    }

    const etag = weakEtag({ updatedAt: item.updatedAt });
    if (etagMatches(request, etag)) {
      return new Response(null, {
        status: 304,
        headers: { etag, "x-request-id": requestId, "cache-control": "no-store" },
      });
    }

    return new Response(JSON.stringify(item), {
      status: 200,
      headers: {
        "content-type": "application/json",
        etag,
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
