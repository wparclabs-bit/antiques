import { expect, test } from "vitest";
import { prisma } from "@/lib/db";
import {
  API_SCOPES,
  API_TOKEN_PREFIX,
  generateApiToken,
  hashApiToken,
  parseBearerToken,
  principalHasScope,
  tokenPrincipal,
  type ApiPrincipal,
} from "./api-auth";

// The token format, hashing, lookup and the scope gate. The scope matrix
// lives here so the rules are proven BEFORE any real token is minted
// (standing rule, file 15).

function tokenScopes(scopes: string[]): ApiPrincipal {
  return { kind: "token", token: { id: "test", name: "test", scopes } };
}

test("generateApiToken emits the documented format", () => {
  const { token, hash, prefix } = generateApiToken();
  expect(token.startsWith(API_TOKEN_PREFIX)).toBe(true);
  expect(token).toMatch(/^antq_v1_[0-9a-f]{32}$/);
  expect(hash).toMatch(/^[0-9a-f]{64}$/); // sha256 hex
  expect(prefix).toBe(token.slice(0, API_TOKEN_PREFIX.length + 8));
  // Two tokens never collide.
  expect(generateApiToken().token).not.toBe(token);
});

test("hashApiToken is deterministic sha256 of the full token", () => {
  const { token } = generateApiToken();
  expect(hashApiToken(token)).toBe(hashApiToken(token));
  expect(hashApiToken(token)).toMatch(/^[0-9a-f]{64}$/);
});

test("parseBearerToken accepts exactly the documented scheme", () => {
  const { token } = generateApiToken();
  expect(parseBearerToken(`Bearer ${token}`)).toBe(token);
  expect(parseBearerToken(`bearer ${token}`)).toBeNull(); // scheme is case-sensitive per RFC opt-in
  expect(parseBearerToken(token)).toBeNull(); // no Bearer prefix
  expect(parseBearerToken("Bearer wrong-format")).toBeNull();
  expect(parseBearerToken(null)).toBeNull();
});

test("tokenPrincipal resolves a valid token row and stamps lastUsedAt", async () => {
  const { token, hash, prefix } = generateApiToken();
  await prisma.apiToken.create({
    data: { name: "lookup", prefix, tokenHash: hash, scopes: ["catalog:read"] },
  });

  const principal = await tokenPrincipal(token);
  expect(principal).not.toBeNull();
  expect(principal?.token.scopes).toEqual(["catalog:read"]);
  expect(principal?.token.name).toBe("lookup");

  // The lookup stamps lastUsedAt (Settings shows dead tokens).
  const row = await prisma.apiToken.findUnique({ where: { tokenHash: hash } });
  expect(row?.lastUsedAt).not.toBeNull();
});

test("tokenPrincipal: the plaintext never persists — only the hash", async () => {
  const { token, hash } = generateApiToken();
  await prisma.apiToken.create({
    data: { name: "hashed", prefix: "antq_v1_deadbeef", tokenHash: hash, scopes: [] },
  });
  const stored = await prisma.apiToken.findUnique({ where: { tokenHash: hash } });
  expect(stored?.tokenHash).toBe(hashApiToken(token));
  const serialized = JSON.stringify(stored);
  expect(serialized).not.toContain(token.slice(API_TOKEN_PREFIX.length));
});

test("tokenPrincipal: a revoked token is null", async () => {
  const { token, hash, prefix } = generateApiToken();
  await prisma.apiToken.create({
    data: { name: "revoked", prefix, tokenHash: hash, scopes: ["catalog:read"] },
  });
  expect(await tokenPrincipal(token)).not.toBeNull();

  await prisma.apiToken.update({
    where: { tokenHash: hash },
    data: { revokedAt: new Date() },
  });
  expect(await tokenPrincipal(token)).toBeNull();
});

test("tokenPrincipal: an expired token is null even when not revoked", async () => {
  const { token, hash, prefix } = generateApiToken();
  await prisma.apiToken.create({
    data: {
      name: "expired",
      prefix,
      tokenHash: hash,
      scopes: ["catalog:read"],
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  expect(await tokenPrincipal(token)).toBeNull();
});

test("principalHasScope: exact match, and finance is its own gate", () => {
  const reader = tokenScopes(["catalog:read"]);
  expect(principalHasScope(reader, "catalog:read")).toBe(true);
  expect(principalHasScope(reader, "finance:read")).toBe(false);
  expect(principalHasScope(reader, "catalog:write")).toBe(false);

  const finance = tokenScopes(["catalog:read", "finance:read"]);
  expect(principalHasScope(finance, "finance:read")).toBe(true);
});

test("the scope allowlist is the documented five", () => {
  expect(API_SCOPES).toEqual([
    "catalog:read",
    "catalog:write",
    "finance:read",
    "settings:write",
    "export:run",
  ]);
});
