import { parseBearerToken, tokenPrincipal } from "@/lib/auth/api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { listSales, type Principal } from "@/lib/sales/service";
import { problemResponse } from "@/lib/api/problem";
import { etagMatches, weakEtag } from "@/lib/api/etag";
import { connection } from "next/server";
import { getRequestId } from "@/lib/request-id";

// GET /api/v1/sales — the sold ledger across the catalog (file 15 §1
// slice 2). finance:read gates it; cursor pagination on (soldOn, id);
// ETag from the returned page — never an aggregate.


export async function GET(request: Request) {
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

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  if (limitParam !== null && !/^\d+$/.test(limitParam)) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "The limit must be a positive integer.",
    }, requestId);
  }

  try {
    const principalRow: Principal = { kind: "token", row: principal.token };
    const page = await listSales(principalRow, {
      marketplaceId: url.searchParams.get("marketplaceId") ?? undefined,
      soldOnFrom: url.searchParams.get("soldOnFrom") ?? undefined,
      soldOnTo: url.searchParams.get("soldOnTo") ?? undefined,
      limit: limitParam === null ? undefined : Number(limitParam),
      cursor: url.searchParams.get("cursor") ?? undefined,
    });

    const etag = weakEtag({ data: page.data, cursor: page.meta.nextCursor });
    if (etagMatches(request, etag)) {
      return new Response(null, {
        status: 304,
        headers: { etag, "x-request-id": requestId, "cache-control": "no-store" },
      });
    }

    return new Response(JSON.stringify(page), {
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
