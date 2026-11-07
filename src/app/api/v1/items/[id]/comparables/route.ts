import { parseBearerToken, tokenPrincipal } from "@/lib/auth/api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { listComparables, type Principal } from "@/lib/valuation/service";
import { problemResponse } from "@/lib/api/problem";
import { connection } from "next/server";
import { getRequestId } from "@/lib/request-id";

// GET /api/v1/items/{id}/comparables — finance:read (file 15 §1 slice 2).
// Unknown item → 404; missing scope → 403; empty evidence list → 200 [].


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
