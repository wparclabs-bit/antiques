import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { ForbiddenError } from "@/lib/auth/errors";
import { getItem, type Principal } from "@/lib/catalog/service";
import { updateItemRecord, deleteItemDraft } from "@/lib/catalog/write-service";
import { problemResponse } from "@/lib/api/problem";
import { etagMatches, weakEtag } from "@/lib/api/etag";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { problemForThrown } from "@/lib/api/error-mapping";

// GET /api/v1/items/{id} — token + catalog:read (file 15 §3.2). ETag from
// the row's updatedAt; 404 as problem+json.
// PATCH /api/v1/items/{id} — token + catalog:write (Phase 4, PR 4.2; file
// 03 §4 row 6): a partial edit; If-Match is the optimistic-concurrency
// precondition (spec amendment 2026-11-16 — stale → 412 CONFLICT_STATE).
// DELETE /api/v1/items/{id} — token + catalog:write: DRAFTS ONLY, the
// typed-name confirm mirrors the cockpit's Owner-only Delete Item.

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  const parsed = await parseJsonBody(request, { allowed: ITEM_FIELDS });
  if (!parsed.ok) return parsed.response;

  try {
    const item = await updateItemRecord(
      { kind: "token", row: principal.token },
      id,
      parsed.body,
      {
        ifMatch: request.headers.get("if-match") ?? undefined,
        requestId,
        ip: clientIp(request),
      }
    );
    if (!item) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}`,
      }, requestId);
    }
    return new Response(JSON.stringify(item), {
      status: 200,
      headers: {
        "content-type": "application/json",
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

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  const parsed = await parseJsonBody(request, { allowed: ["confirm"] });
  if (!parsed.ok) return parsed.response;
  const confirm = typeof parsed.body.confirm === "string" ? parsed.body.confirm : "";
  if (!confirm) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "The deletion needs the piece's name as confirmation.",
      detail: "confirm: send the piece's exact name.",
    }, requestId);
  }

  try {
    const result = await deleteItemDraft(
      { kind: "token", row: principal.token },
      id,
      confirm,
      { requestId, ip: clientIp(request) }
    );
    if (!result) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}`,
      }, requestId);
    }
    return new Response(JSON.stringify({ deleted: true, id }), {
      status: 200,
      headers: {
        "content-type": "application/json",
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

// The POST body's contract — shared with the collection route's POST.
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
