import { parseBearerToken, tokenPrincipal } from "@/lib/auth/api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { listItems, type Principal } from "@/lib/catalog/service";
import { problemResponse } from "@/lib/api/problem";
import { etagMatches, weakEtag } from "@/lib/api/etag";
import { getRequestId } from "@/lib/request-id";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";

// GET /api/v1/items — token + catalog:read (file 15 §3.2). Cursor keyset
// pagination, allowlisted filters and sorts, ETag from the returned page.

const STATES: ItemState[] = [
  "DRAFT",
  "CATALOGED",
  "LISTED",
  "RESERVED",
  "SOLD",
  "SHIPPED",
];
const CATEGORIES: ItemCategory[] = [
  "FURNITURE",
  "SEATING",
  "TABLES",
  "CABINETS_STORAGE",
  "DECOR",
  "CERAMICS_PORCELAIN",
  "ART_PAINTINGS",
  "BOOKS",
  "WATCH",
  "PEN",
  "FASHION",
  "OTHER",
];

export async function GET(request: Request) {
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
  const state = url.searchParams.get("state");
  const category = url.searchParams.get("category");
  if (state !== null && !STATES.includes(state as ItemState)) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "Unknown state filter.",
    }, requestId);
  }
  if (category !== null && !CATEGORIES.includes(category as ItemCategory)) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "Unknown category filter.",
    }, requestId);
  }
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
    const query = {
      state: (state ?? undefined) as ItemState | undefined,
      category: (category ?? undefined) as ItemCategory | undefined,
      fiftyYearsOld: url.searchParams.has("fiftyYearsOld")
        ? url.searchParams.get("fiftyYearsOld") === "true"
        : undefined,
      q: url.searchParams.get("q") ?? undefined,
      limit: limitParam === null ? 50 : Number(limitParam),
      cursor: url.searchParams.get("cursor") ?? undefined,
      sort: url.searchParams.get("sort") ?? undefined,
    };

    const page = await listItems(principalRow, query);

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
