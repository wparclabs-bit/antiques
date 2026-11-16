import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";
import {
  READ_RATE_LIMIT,
  WRITE_RATE_LIMIT,
  checkRateLimit,
  rateLimitHeaders,
} from "@/lib/api/rate-limit";

// Phase 4 (PR 4.1): per-token fixed-window rate limits (file 03 §9) —
// 120 req/min reads, 30 req/min writes, per-KIND windows (the doc's single
// pair is split at implementation: read traffic must never eat the write
// budget). Real Postgres: the counter lives on the ApiToken row because
// in-memory counters are per-instance fiction on serverless.

let tokenId = "";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "ApiToken" CASCADE`);
  const minted = generateApiToken();
  const row = await prisma.apiToken.create({
    data: { name: "limiter", prefix: minted.prefix, tokenHash: minted.hash, scopes: ["catalog:read"] },
  });
  tokenId = row.id;
});

test("a fresh token's first read is allowed with 119 left", async () => {
  const result = await checkRateLimit(tokenId, "read");
  expect(result.allowed).toBe(true);
  expect(result.limit).toBe(READ_RATE_LIMIT);
  expect(result.remaining).toBe(READ_RATE_LIMIT - 1);
});

test("the 121st read inside the window is blocked with retry headers", async () => {
  for (let i = 0; i < READ_RATE_LIMIT; i += 1) {
    const result = await checkRateLimit(tokenId, "read");
    expect(result.allowed).toBe(true);
  }
  const blocked = await checkRateLimit(tokenId, "read");
  expect(blocked.allowed).toBe(false);
  expect(blocked.remaining).toBe(0);

  const headers = rateLimitHeaders(blocked);
  expect(headers["ratelimit-limit"]).toBe(String(READ_RATE_LIMIT));
  expect(headers["ratelimit-remaining"]).toBe("0");
  expect(Number(headers["ratelimit-reset"])).toBeGreaterThan(0);
  expect(Number(headers["retry-after"])).toBeGreaterThan(0);
  expect(Number(headers["retry-after"])).toBeLessThanOrEqual(60);
});

test("a window older than a minute rolls over — the count restarts", async () => {
  await prisma.apiToken.update({
    where: { id: tokenId },
    data: {
      readWindowStartedAt: new Date(Date.now() - 61_000),
      readWindowCount: READ_RATE_LIMIT,
    },
  });
  const result = await checkRateLimit(tokenId, "read");
  expect(result.allowed).toBe(true);
  expect(result.remaining).toBe(READ_RATE_LIMIT - 1);
});

test("the write window is independent and much smaller", async () => {
  for (let i = 0; i < WRITE_RATE_LIMIT; i += 1) await checkRateLimit(tokenId, "write");
  expect((await checkRateLimit(tokenId, "write")).allowed).toBe(false);

  // Filling the write window says nothing about the read window.
  expect((await checkRateLimit(tokenId, "read")).allowed).toBe(true);
  expect((await checkRateLimit(tokenId, "read")).limit).toBe(READ_RATE_LIMIT);
});

test("a blocked write's Retry-After counts down to the write window's edge", async () => {
  await prisma.apiToken.update({
    where: { id: tokenId },
    data: { writeWindowStartedAt: new Date(), writeWindowCount: WRITE_RATE_LIMIT },
  });
  const blocked = await checkRateLimit(tokenId, "write");
  expect(blocked.allowed).toBe(false);
  const headers = rateLimitHeaders(blocked);
  expect(headers["ratelimit-limit"]).toBe(String(WRITE_RATE_LIMIT));
  expect(Number(headers["retry-after"])).toBeGreaterThan(0);
});

test("an expired window's resetSeconds never exceeds the window length", async () => {
  const result = await checkRateLimit(tokenId, "read");
  expect(result.resetSeconds).toBeLessThanOrEqual(60);
  expect(result.resetSeconds).toBeGreaterThan(0);
});
