import { parseBearerToken, tokenPrincipal } from "@/lib/auth/api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { listItemListings, type Principal } from "@/lib/listings/service";
import { problemResponse } from "@/lib/api/problem";
import { connection } from "next/server";
import { getRequestId } from "@/lib/request-id";

// GET /api/v1/items/{id}/listings — catalog:read (file 15 §1 slice 2).
// The flat offer list; the floor mathematics stay in the cockpit view.


export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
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
