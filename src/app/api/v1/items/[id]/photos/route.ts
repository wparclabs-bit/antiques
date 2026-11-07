import { parseBearerToken, tokenPrincipal } from "@/lib/auth/api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { listItemPhotos, type Principal } from "@/lib/catalog/service";
import { problemResponse } from "@/lib/api/problem";
import { getRequestId } from "@/lib/request-id";

// GET /api/v1/items/{id}/photos — token + catalog:read (file 15 §3.2).
// Ordered by position; an unknown item is a 404, not an empty list.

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
    const photos = await listItemPhotos(principalRow, id);
    if (photos === null) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/photos`,
      }, requestId);
    }

    // The wire shape names the field deliveryUrl (docs/architecture/04).
    return new Response(
      JSON.stringify({
        data: photos.map(({ url, ...rest }) => ({ ...rest, deliveryUrl: url })),
      }),
      {
      status: 200,
      headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
          "x-request-id": requestId,
        },
      }
    );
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
