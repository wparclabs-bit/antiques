import { requireApiPrincipal } from "@/lib/api/guard";
import { ForbiddenError } from "@/lib/auth/errors";
import { listItems, type Principal } from "@/lib/catalog/service";
import { createItemDraft } from "@/lib/catalog/write-service";
import { validateItemValuesCreate } from "@/lib/catalog/validation";
import { problemResponse } from "@/lib/api/problem";
import { etagMatches, weakEtag } from "@/lib/api/etag";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { claimIdempotencyKey, replayResponse, requestFingerprint, resolveIdempotencyKey } from "@/lib/api/idempotency";
import { problemForThrown } from "@/lib/api/error-mapping";
import { clientIp } from "@/lib/api/guard";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";

// GET /api/v1/items — token + catalog:read (file 15 §3.2). Cursor keyset
// pagination, allowlisted filters and sorts, ETag from the returned page.
// POST /api/v1/items — token + catalog:write (Phase 4, PR 4.2; file 03 §4
// row 5): create a Draft. Strict JSON body; optional Idempotency-Key.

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

// The POST body's contract (file 04's ItemInput): photos ride their own
// endpoint, cost basis is a cockpit-only finance field.
const ITEM_FIELDS = [
  "name",
  "nameAlt",
  "category",
  "fiftyYearsOld",
  "conditionNotes",
  "provenance",
  "provenanceAlt",
  "attributes",
] as const;

export async function GET(request: Request) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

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

export async function POST(request: Request) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal, tokenHash } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const parsed = await parseJsonBody(request, { allowed: ITEM_FIELDS });
  if (!parsed.ok) return parsed.response;

  const validated = validateItemValuesCreate(parsed.body);
  if (!validated.ok) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "Some fields need attention.",
      detail: Object.entries(validated.fieldErrors)
        .map(([field, message]) => `${field}: ${message}`)
        .join("; "),
    }, requestId);
  }

  const key = request.headers.get("idempotency-key");
  const claim = await claimIdempotencyKey({
    tokenHash,
    request,
    requestHash: requestFingerprint("/api/v1/items", parsed.body),
    requestId,
  });
  if (claim.kind === "replay") return replayResponse(claim, requestId);
  if (claim.kind === "conflict") return claim.response;

  try {
    const item = await createItemDraft(
      { kind: "token", row: principal.token },
      validated.values,
      [],
      { requestId, ip: clientIp(request) }
    );
    const body = JSON.stringify(item);
    if (claim.kind === "claimed" && key) {
      await resolveIdempotencyKey({ tokenHash, key, status: 201, body });
    }
    return new Response(body, {
      status: 201,
      headers: {
        "content-type": "application/json",
        location: `/api/v1/items/${item.id}`,
        etag: weakEtag({ updatedAt: item.updatedAt }),
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
