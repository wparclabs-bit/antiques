import { requireApiPrincipal, clientIp } from "@/lib/api/guard";
import { ForbiddenError } from "@/lib/auth/errors";
import { listItemPhotos, type Principal } from "@/lib/catalog/service";
import { addItemPhotos, reorderItemPhotos } from "@/lib/catalog/write-service";
import { problemResponse } from "@/lib/api/problem";
import { parseJsonBody } from "@/lib/api/body";
import { checkRateLimit, rateLimitedResponse } from "@/lib/api/rate-limit";
import { claimIdempotencyKey, replayResponse, requestFingerprint, resolveIdempotencyKey } from "@/lib/api/idempotency";
import { problemForThrown } from "@/lib/api/error-mapping";
import { API_MAX_PHOTO_BYTES } from "@/lib/photos/cloudinary";

// GET /api/v1/items/{id}/photos — token + catalog:read (file 15 §3.2).
// Ordered by position; an unknown item is a 404, not an empty list.
// POST /api/v1/items/{id}/photos — token + catalog:write (Phase 4, PR 4.2;
// file 03 §4 row 9): multipart upload, 4.5 MB per file enforced BEFORE any
// Cloudinary work (413), ≤10 per item (422 PHOTO_LIMIT), optional
// Idempotency-Key.
// PATCH /api/v1/items/{id}/photos — token + catalog:write (row 10):
// `{photoIds: [...]}` is the item's full new order.

// The multipart handlers need the explicit time budget (file 03 §7):
// Cloudinary uploads and the DB transaction must fit inside Hobby's 60 s
// ceiling. NOTE: the "runtime = nodejs" segment config the doc also
// prescribes is ILLEGAL under this app's cacheComponents mode (the build
// caught it, 2026-11-17) — the Node runtime is already the app's only
// runtime, so the export was removed, not satisfied.
export const maxDuration = 60;

function photoListResponse(photos: { id: string; position: number; url: string | null; publicId: string; format: string; width: number; height: number }[], requestId: string, status = 200) {
  // The wire shape names the field deliveryUrl (docs/architecture/04).
  return new Response(
    JSON.stringify({
      photos: photos.map(({ url, ...rest }) => ({ ...rest, deliveryUrl: url })),
    }),
    {
      status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    }
  );
}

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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPrincipal(request);
  if (!auth.ok) return auth.response;
  const { requestId, principal, tokenHash } = auth;

  const limit = await checkRateLimit(principal.token.id, "write");
  if (!limit.allowed) return rateLimitedResponse(request, "write", limit, requestId);

  const { id } = await params;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "The body must be multipart/form-data with `photos` file fields.",
    }, requestId);
  }

  const files = form
    .getAll("photos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  for (const file of files) {
    if (file.size > API_MAX_PHOTO_BYTES) {
      return problemResponse(request, {
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        title: "That photo is too large for the API.",
        detail: `API uploads cap at 4.5 MB per file (the platform's ingress limit) — downscale before sending, like the cockpit does.`,
      }, requestId);
    }
  }

  const key = request.headers.get("idempotency-key");
  const claim = await claimIdempotencyKey({
    tokenHash,
    request,
    requestHash: requestFingerprint(`/api/v1/items/${id}/photos`, { files: files.map((file) => `${file.name}:${file.size}`) }),
    requestId,
  });
  if (claim.kind === "replay") return replayResponse(claim, requestId);
  if (claim.kind === "conflict") return claim.response;

  try {
    const photos = await addItemPhotos(
      { kind: "token", row: principal.token },
      id,
      files,
      { requestId, ip: clientIp(request) }
    );
    if (photos === null) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/photos`,
      }, requestId);
    }
    const body = JSON.stringify({ photos: photos.map(({ url, ...rest }) => ({ ...rest, deliveryUrl: url })) });
    if (claim.kind === "claimed" && key) {
      await resolveIdempotencyKey({ tokenHash, key, status: 201, body });
    }
    return new Response(body, { status: 201, headers: { "content-type": "application/json", "cache-control": "no-store", "x-request-id": requestId } });
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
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

  const parsed = await parseJsonBody(request, { allowed: ["photoIds"] });
  if (!parsed.ok) return parsed.response;

  const photoIds = parsed.body.photoIds;
  if (
    !Array.isArray(photoIds) ||
    photoIds.some((entry) => typeof entry !== "string")
  ) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "photoIds must be a list of photo ids — the item's full new order.",
    }, requestId);
  }

  try {
    const photos = await reorderItemPhotos(
      { kind: "token", row: principal.token },
      id,
      photoIds as string[],
      { requestId, ip: clientIp(request) }
    );
    if (photos === null) {
      return problemResponse(request, {
        status: 404,
        code: "NOT_FOUND",
        title: "No such item.",
        instance: `/api/v1/items/${id}/photos`,
      }, requestId);
    }
    return photoListResponse(photos, requestId);
  } catch (error) {
    const mapped = problemForThrown(request, error, requestId);
    if (mapped) return mapped;
    throw error;
  }
}
