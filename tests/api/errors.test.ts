import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { GET as itemsGET } from "@/app/api/v1/items/route";
import { GET as itemGET } from "@/app/api/v1/items/[id]/route";
import { GET as photosGET } from "@/app/api/v1/items/[id]/photos/route";
import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";

// Phase 3 PR 3.3 — the error-shape suite: EVERY error response is RFC 9457
// problem+json with type/title/status/code/requestId present, and the
// X-Request-Id header matches the body's requestId.

type Problem = Record<string, unknown>;

function expectProblemShape(body: Problem, status: number, code: string) {
  expect(body.status).toBe(status);
  expect(body.code).toBe(code);
  expect(body.type).toBe("about:blank");
  expect(body.title).toBeTypeOf("string");
  expect(body.requestId).toBeTypeOf("string");
  expect((body.requestId as string).length).toBeGreaterThan(0);
}

async function assertProblem(
  response: Response,
  status: number,
  code: string
) {
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toContain("application/problem+json");
  const body = (await response.json()) as Problem;
  expectProblemShape(body, status, code);
  // The header echo must match the body — one id, two places.
  expect(response.headers.get("x-request-id")).toBe(body.requestId);
  return body;
}

let reader = "";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "ApiToken", "Item" CASCADE`);
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "reader",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read"],
    },
  });
  reader = minted.token;
});

test("401 without a token carries the full problem shape + matching header", async () => {
  await assertProblem(await itemsGET(
    new Request("https://x/api/v1/items")
  ), 401, "UNAUTHENTICATED");
});

test("401 for an unknown token carries the full problem shape", async () => {
  await assertProblem(await itemsGET(
    new Request("https://x/api/v1/items", {
      headers: { authorization: "Bearer antq_v1_ffffffffffffffffffffffffffffffff" },
    })
  ), 401, "UNAUTHENTICATED");
});

test("403 for a missing scope carries the full problem shape", async () => {
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "finance-only",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["finance:read"],
    },
  });
  const response = await itemsGET(
    new Request("https://x/api/v1/items", {
      headers: { authorization: `Bearer ${minted.token}` },
    })
  );
  const body = await assertProblem(response, 403, "FORBIDDEN");
  expect(body.detail).toContain("catalog:read");
});

test("404 for an unknown item carries the full problem shape", async () => {
  await assertProblem(await itemGET(
    new Request("https://x/api/v1/items/no-such-id", {
      headers: { authorization: `Bearer ${reader}` },
    }),
    { params: Promise.resolve({ id: "no-such-id" }) }
  ), 404, "NOT_FOUND");
});

test("404 on the photos route carries the full problem shape", async () => {
  await assertProblem(await photosGET(
    new Request("https://x/api/v1/items/no-such-id/photos", {
      headers: { authorization: `Bearer ${reader}` },
    }),
    { params: Promise.resolve({ id: "no-such-id" }) }
  ), 404, "NOT_FOUND");
});

test("422 for a bad query param carries the full problem shape", async () => {
  await assertProblem(await itemsGET(
    new Request("https://x/api/v1/items?state=NOT_A_STATE", {
      headers: { authorization: `Bearer ${reader}` },
    })
  ), 422, "VALIDATION_FAILED");
});

test("422 for a non-numeric limit carries the full problem shape", async () => {
  await assertProblem(await itemsGET(
    new Request("https://x/api/v1/items?limit=nope", {
      headers: { authorization: `Bearer ${reader}` },
    })
  ), 422, "VALIDATION_FAILED");
});
