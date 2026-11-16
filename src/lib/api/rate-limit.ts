import { prisma } from "@/lib/db";
import { problemResponse } from "@/lib/api/problem";
import { getRequestId } from "@/lib/request-id";

// Per-token fixed-window rate limits (Phase 4, PR 4.1 — file 03 §9).
// Counters live on the ApiToken row because in-memory counters are
// per-instance fiction on serverless. 120 req/min for reads, 30 req/min
// for writes — in PER-KIND windows: the doc's single (windowStartedAt,
// windowCount) pair would let 120/min read traffic eat a script's
// 30/min write budget, which is exactly the traffic a dealer-trip script
// makes. The small read-then-write race at the window edge is accepted at
// family scale (single-digit tokens, a few requests a minute).

export const READ_RATE_LIMIT = 120;
export const WRITE_RATE_LIMIT = 30;
const WINDOW_MS = 60_000;

export type RateLimitKind = "read" | "write";

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  // Seconds until the window rolls over — feeds Retry-After.
  resetSeconds: number;
};

export async function checkRateLimit(
  tokenId: string,
  kind: RateLimitKind
): Promise<RateLimitResult> {
  const limit = kind === "read" ? READ_RATE_LIMIT : WRITE_RATE_LIMIT;

  const row = await prisma.apiToken.findUnique({
    where: { id: tokenId },
    select: {
      readWindowStartedAt: true,
      readWindowCount: true,
      writeWindowStartedAt: true,
      writeWindowCount: true,
    },
  });
  // The principal was just resolved from this row, so a miss here is a
  // concurrent revoke mid-request — fail open and let the scope gates do
  // their job.
  if (!row) return { allowed: true, limit, remaining: limit - 1, resetSeconds: WINDOW_MS / 1000 };

  const now = new Date();
  const startedAt = kind === "read" ? row.readWindowStartedAt : row.writeWindowStartedAt;
  const count = kind === "read" ? row.readWindowCount : row.writeWindowCount;

  if (!startedAt || now.getTime() - startedAt.getTime() >= WINDOW_MS) {
    await prisma.apiToken.update({
      where: { id: tokenId },
      data: kind === "read"
        ? { readWindowStartedAt: now, readWindowCount: 1 }
        : { writeWindowStartedAt: now, writeWindowCount: 1 },
    });
    return { allowed: true, limit, remaining: limit - 1, resetSeconds: WINDOW_MS / 1000 };
  }

  const nextCount = count + 1;
  await prisma.apiToken.update({
    where: { id: tokenId },
    data: kind === "read" ? { readWindowCount: nextCount } : { writeWindowCount: nextCount },
  });

  return {
    allowed: nextCount <= limit,
    limit,
    remaining: Math.max(0, limit - nextCount),
    resetSeconds: Math.max(1, Math.ceil((startedAt.getTime() + WINDOW_MS - now.getTime()) / 1000)),
  };
}

// Header names are lowercase here; the Headers constructor normalizes and
// reads are case-insensitive on the wire (03 §9: RateLimit-*, Retry-After).
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "ratelimit-limit": String(result.limit),
    "ratelimit-remaining": String(result.remaining),
    "ratelimit-reset": String(result.resetSeconds),
    "retry-after": String(result.resetSeconds),
  };
}

export async function rateLimitedResponse(
  request: Request,
  kind: RateLimitKind,
  result: RateLimitResult,
  requestId?: string | null
): Promise<Response> {
  return problemResponse(request, {
    status: 429,
    code: "RATE_LIMITED",
    title: "Too many requests — slow down.",
    detail: `The ${kind} limit is ${result.limit} requests per minute per token.`,
  }, requestId ?? (await getRequestId()), rateLimitHeaders(result));
}
