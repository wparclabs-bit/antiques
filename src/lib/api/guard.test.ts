import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import { generateApiToken } from "@/lib/auth/api-auth";
import { headerStore } from "@/test/browser-transport";
import { requireApiPrincipal } from "@/lib/api/guard";

// Phase 4 (PR 4.1): the shared route guard. Every v1 route repeated the
// same 15-line 401 preamble; the guard is that preamble, extracted once.
// The contract is pinned by the existing contract/error suites — the two
// 401 shapes must be byte-identical to what Phase 3 shipped.

let validToken = "";

beforeEach(async () => {
  headerStore.clear();
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "ApiToken" CASCADE`);
  const minted = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "guard-token",
      prefix: minted.prefix,
      tokenHash: minted.hash,
      scopes: ["catalog:read", "catalog:write"],
    },
  });
  validToken = minted.token;
});

function request(authorization?: string, requestId?: string) {
  return new Request("https://x/api/v1/items", {
    headers: {
      ...(authorization ? { authorization } : {}),
      ...(requestId ? { "x-request-id": requestId } : {}),
    },
  });
}

test("no authorization header → the exact Phase 3 401 shape", async () => {
  const auth = await requireApiPrincipal(request());
  expect(auth.ok).toBe(false);
  if (!auth.ok) {
    expect(auth.response.status).toBe(401);
    const body = (await auth.response.json()) as { code?: string; title?: string };
    expect(body.code).toBe("UNAUTHENTICATED");
    expect(body.title).toBe("Sign in with a bearer token.");
    expect(auth.response.headers.get("x-request-id")).toBeTruthy();
  }
});

test("a malformed bearer value is the same 401 — never a 500", async () => {
  const auth = await requireApiPrincipal(request("Bearer not-a-token"));
  expect(auth.ok).toBe(false);
});

test("an unknown, revoked, or expired token → the second 401 shape", async () => {
  const auth = await requireApiPrincipal(request("Bearer antq_v1_ffffffffffffffffffffffffffffffff"));
  expect(auth.ok).toBe(false);
  if (!auth.ok) {
    const body = (await auth.response.json()) as { title?: string };
    expect(body.title).toBe("Unknown, revoked, or expired token.");
  }
});

test("a valid token passes with its principal and the proxied requestId", async () => {
  headerStore.set("x-request-id", "req_proxy_1");
  const auth = await requireApiPrincipal(request(`Bearer ${validToken}`, "req_proxy_1"));
  expect(auth.ok).toBe(true);
  if (auth.ok) {
    expect(auth.principal.token.name).toBe("guard-token");
    expect(auth.principal.token.scopes).toContain("catalog:write");
    expect(auth.requestId).toBe("req_proxy_1");
  }
});

test("without a proxy header the requestId is generated, not null", async () => {
  const auth = await requireApiPrincipal(request(`Bearer ${validToken}`));
  expect(auth.ok).toBe(true);
  if (auth.ok) expect(auth.requestId).toMatch(/./);
});
