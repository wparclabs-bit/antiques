import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { problemResponse } from "@/lib/api/problem";
import { getRequestId } from "@/lib/request-id";

// Idempotent unsafe writes (Phase 4, PR 4.1 — file 03 §8). An unsafe POST
// may carry an `Idempotency-Key` (client-generated, ≤ 128 chars): the
// first request claims the key and stores its response on resolve; a
// network retry with the same key + same body replays the stored answer
// instead of duplicating the row; the same key with a DIFFERENT body is a
// client bug → 409. The (tokenHash, key) unique index is both the replay
// probe and the race guard — two concurrent claims cannot both win.
// `PUT /v1/items/{id}/sale` never calls this: the DB's unique itemId is
// its idempotency mechanism (03 §8).

export const IDEMPOTENCY_KEY_MAX = 128;
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

// Pins route + body: the same key used on a different endpoint or with a
// different payload is a different request.
export function requestFingerprint(route: string, body: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify({ route, body }))
    .digest("hex");
}

export type IdempotencyClaim =
  | { kind: "fresh" }
  | { kind: "claimed" }
  | { kind: "replay"; status: number; body: string }
  | { kind: "conflict"; response: Response };

export async function claimIdempotencyKey(input: {
  tokenHash: string;
  request: Request;
  requestHash: string;
  requestId?: string | null;
}): Promise<IdempotencyClaim> {
  const key = input.request.headers.get("idempotency-key");
  if (!key) return { kind: "fresh" };

  const requestId = input.requestId ?? (await getRequestId());

  if (key.length > IDEMPOTENCY_KEY_MAX) {
    return {
      kind: "conflict",
      response: problemResponse(input.request, {
        status: 422,
        code: "VALIDATION_FAILED",
        title: "Invalid Idempotency-Key.",
        detail: `The key is longer than ${IDEMPOTENCY_KEY_MAX} characters.`,
      }, requestId),
    };
  }

  const probe = async () =>
    prisma.apiIdempotencyKey.findUnique({
      where: { tokenHash_key: { tokenHash: input.tokenHash, key } },
    });

  let existing = await probe();
  if (existing && existing.expiresAt <= new Date()) {
    // Expired claims are garbage on sight — the key is fresh again.
    await prisma.apiIdempotencyKey.delete({ where: { id: existing.id } });
    existing = null;
  }

  if (!existing) {
    try {
      await prisma.apiIdempotencyKey.create({
        data: {
          tokenHash: input.tokenHash,
          key,
          requestHash: input.requestHash,
          status: 0,
          expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        },
      });
      return { kind: "claimed" };
    } catch (error) {
      // The race guard fired: a concurrent winner claimed between the
      // probe and the create. Fall through to judge that winner's row.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        throw error;
      }
      existing = await probe();
      if (!existing) throw error;
    }
  }

  return judge(existing, input.request, input.requestHash, requestId);
}

function judge(
  row: { requestHash: string; status: number; responseBody: Uint8Array | null },
  request: Request,
  requestHash: string,
  requestId: string
): IdempotencyClaim {
  if (row.requestHash !== requestHash) {
    return {
      kind: "conflict",
      response: problemResponse(request, {
        status: 409,
        code: "IDEMPOTENCY_REPLAY_CONFLICT",
        title: "This Idempotency-Key was used for a different request.",
        detail: "Reuse a key only for retries of the exact same request — or mint a new key.",
      }, requestId),
    };
  }
  if (row.responseBody === null) {
    // Claimed but not resolved: an identical request is still in flight.
    return {
      kind: "conflict",
      response: problemResponse(request, {
        status: 409,
        code: "IDEMPOTENCY_REPLAY_CONFLICT",
        title: "An identical request with this key is still in flight.",
        detail: "Wait for it to finish, then retry with the same key if needed.",
      }, requestId),
    };
  }
  // Prisma's Bytes arrive as a Uint8Array — whose toString() ignores
  // encodings — so decode through an explicit Buffer copy.
  return {
    kind: "replay",
    status: row.status,
    body: Buffer.from(row.responseBody).toString("utf8"),
  };
}

export async function resolveIdempotencyKey(input: {
  tokenHash: string;
  key: string;
  status: number;
  body: string;
}): Promise<void> {
  await prisma.apiIdempotencyKey.updateMany({
    where: { tokenHash: input.tokenHash, key: input.key },
    data: {
      status: input.status,
      responseBody: Buffer.from(input.body, "utf8"),
    },
  });
}

// A replay carries the ORIGINAL status and body with a marker header, so
// a scripted consumer can tell "your first attempt worked" from a fresh
// answer.
export function replayResponse(
  claim: Extract<IdempotencyClaim, { kind: "replay" }>,
  requestId?: string | null
): Response {
  return new Response(claim.body, {
    status: claim.status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "idempotency-replayed": "true",
      ...(requestId ? { "x-request-id": requestId } : {}),
    },
  });
}
