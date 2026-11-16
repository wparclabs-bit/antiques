import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";
import {
  IDEMPOTENCY_KEY_MAX,
  claimIdempotencyKey,
  replayResponse,
  requestFingerprint,
  resolveIdempotencyKey,
} from "@/lib/api/idempotency";

// Phase 4 (PR 4.1): idempotent unsafe writes (file 03 §8). An unsafe POST
// may carry an Idempotency-Key; the FIRST request claims the key, stores
// its response on resolve, and any retry with the same key + body replays
// the stored answer. Same key + different body is a conflict — that's a
// client bug, not a retry. Real Postgres: the (tokenHash, key) unique
// index is the race guard, exactly as the spec wrote it.

let tokenHash = "";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "ApiIdempotencyKey", "ApiToken" CASCADE`);
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: { name: "idem", prefix: minted.prefix, tokenHash: minted.hash, scopes: ["catalog:write"] },
  });
  tokenHash = minted.hash;
});

test("a request without an Idempotency-Key is simply fresh — nothing stored", async () => {
  const claim = await claimIdempotencyKey({ tokenHash, request: new Request("https://x/api/v1/items", { method: "POST" }), requestHash: "h1" });
  expect(claim.kind).toBe("fresh");
  const stored = await prisma.apiIdempotencyKey.findMany({ where: { tokenHash } });
  expect(stored).toHaveLength(0);
});

test("an over-long key is refused before anything is claimed", async () => {
  const request = new Request("https://x/api/v1/items", {
    method: "POST",
    headers: { "idempotency-key": "k".repeat(IDEMPOTENCY_KEY_MAX + 1) },
  });
  const claim = await claimIdempotencyKey({ tokenHash, request, requestHash: "h1" });
  expect(claim.kind).toBe("conflict");
  if (claim.kind === "conflict") {
    expect(claim.response.status).toBe(422);
    const body = (await claim.response.json()) as { code?: string };
    expect(body.code).toBe("VALIDATION_FAILED");
  }
  expect(await prisma.apiIdempotencyKey.count()).toBe(0);
});

test("claim → resolve → same key + same body replays the stored response", async () => {
  const request = new Request("https://x/api/v1/items", {
    method: "POST",
    headers: { "idempotency-key": "trip-1" },
  });
  const first = await claimIdempotencyKey({ tokenHash, request, requestHash: "h1" });
  expect(first.kind).toBe("claimed");

  await resolveIdempotencyKey({ tokenHash, key: "trip-1", status: 201, body: '{"id":"cmhx"}' });

  const second = await claimIdempotencyKey({ tokenHash, request, requestHash: "h1" });
  expect(second.kind).toBe("replay");
  if (second.kind === "replay") {
    expect(second.status).toBe(201);
    expect(second.body).toBe('{"id":"cmhx"}');
    const response = replayResponse(second, "req_1");
    expect(response.headers.get("idempotency-replayed")).toBe("true");
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("x-request-id")).toBe("req_1");
  }
});

test("same key + different body → 409 conflict, no replay", async () => {
  const request = new Request("https://x/api/v1/items", {
    method: "POST",
    headers: { "idempotency-key": "trip-1" },
  });
  await claimIdempotencyKey({ tokenHash, request, requestHash: "h1" });
  await resolveIdempotencyKey({ tokenHash, key: "trip-1", status: 201, body: '{"id":"cmhx"}' });

  const clash = await claimIdempotencyKey({ tokenHash, request, requestHash: "h2" });
  expect(clash.kind).toBe("conflict");
  if (clash.kind === "conflict") {
    expect(clash.response.status).toBe(409);
    const body = (await clash.response.json()) as { code?: string };
    expect(body.code).toBe("IDEMPOTENCY_REPLAY_CONFLICT");
  }
});

test("a concurrent claim is blocked by the unique index — the loser conflicts", async () => {
  // Simulate the winner having claimed moments ago and not resolved yet:
  // same fingerprint, responseBody still null.
  await prisma.apiIdempotencyKey.create({
    data: {
      tokenHash,
      key: "trip-1",
      requestHash: "h1",
      status: 0,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  const request = new Request("https://x/api/v1/items", {
    method: "POST",
    headers: { "idempotency-key": "trip-1" },
  });
  const loser = await claimIdempotencyKey({ tokenHash, request, requestHash: "h1" });
  expect(loser.kind).toBe("conflict");
  if (loser.kind === "conflict") expect(loser.response.status).toBe(409);
});

test("an expired claim is garbage-collected on sight — the key is fresh again", async () => {
  await prisma.apiIdempotencyKey.create({
    data: {
      tokenHash,
      key: "trip-1",
      requestHash: "old",
      status: 201,
      responseBody: Buffer.from('{"id":"old"}'),
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  const request = new Request("https://x/api/v1/items", {
    method: "POST",
    headers: { "idempotency-key": "trip-1" },
  });
  const claim = await claimIdempotencyKey({ tokenHash, request, requestHash: "h1" });
  expect(claim.kind).toBe("claimed");
  expect(await prisma.apiIdempotencyKey.count({ where: { requestHash: "old" } })).toBe(0);
});

test("keys are scoped per token — another token's key does not collide", async () => {
  await prisma.apiIdempotencyKey.create({
    data: {
      tokenHash: "other-token",
      key: "trip-1",
      requestHash: "h1",
      status: 201,
      responseBody: Buffer.from("{}"),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  const request = new Request("https://x/api/v1/items", {
    method: "POST",
    headers: { "idempotency-key": "trip-1" },
  });
  const claim = await claimIdempotencyKey({ tokenHash, request, requestHash: "h9" });
  expect(claim.kind).toBe("claimed");
});

test("the fingerprint pins route + body — different route, same body, different hash", () => {
  const body = { name: "Lemari" };
  expect(requestFingerprint("/api/v1/items", body)).not.toBe(requestFingerprint("/api/v1/sales", body));
  expect(requestFingerprint("/api/v1/items", body)).toBe(requestFingerprint("/api/v1/items", body));
  expect(requestFingerprint("/api/v1/items", { name: "Meja" })).not.toBe(requestFingerprint("/api/v1/items", body));
});
