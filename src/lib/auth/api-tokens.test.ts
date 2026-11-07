import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signIn } from "@/lib/auth/actions";
import { ForbiddenError } from "@/lib/auth/errors";
import { cookieStore } from "@/test/browser-transport";
import {
  listApiTokens,
  mintApiToken,
  revokeApiToken,
  type TokenFormState,
} from "@/lib/auth/api-tokens";
import { hashApiToken } from "@/lib/auth/api-auth";

const initial: TokenFormState = { error: null, token: null };

function form(fields: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const v of Array.isArray(value) ? value : [value]) fd.append(key, v);
  }
  return fd;
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "User", "Session", "ApiToken" CASCADE`);
  cookieStore.clear();
});

test("an Owner mints a token: plaintext shown once, only the hash stored", async () => {
  await prisma.user.create({
    data: {
      email: "owner@test.local",
      name: "Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
  await expect(
    signIn({ error: null }, form({ email: "owner@test.local", password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const result = await mintApiToken(
    initial,
    form({ name: "Family laptop", scopes: ["catalog:read", "finance:read"] })
  );

  expect(result.error).toBeNull();
  expect(result.token).toMatch(/^antq_v1_[0-9a-f]{32}$/);

  const rows = await prisma.apiToken.findMany();
  expect(rows).toHaveLength(1);
  expect(rows[0].name).toBe("Family laptop");
  expect(rows[0].tokenHash).toBe(hashApiToken(result.token!));
  expect(rows[0].prefix).toBe(result.token!.slice(0, 16));
  expect(rows[0].scopes).toEqual(["catalog:read", "finance:read"]);
  expect(rows[0].revokedAt).toBeNull();
});

test("the minted plaintext never survives in the database", async () => {
  await prisma.user.create({
    data: {
      email: "owner@test.local",
      name: "Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
  await expect(
    signIn({ error: null }, form({ email: "owner@test.local", password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const result = await mintApiToken(initial, form({ name: "t", scopes: ["catalog:read"] }));
  const serialized = JSON.stringify(await prisma.apiToken.findMany());
  expect(serialized).not.toContain(result.token!.slice("antq_v1_".length));
});

test("minting without a session is rejected; so is an empty name or bad scope", async () => {
  await expect(
    mintApiToken(initial, form({ name: "x", scopes: ["catalog:read"] }))
  ).rejects.toThrow(ForbiddenError);

  await prisma.user.create({
    data: {
      email: "owner@test.local",
      name: "Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
  await expect(
    signIn({ error: null }, form({ email: "owner@test.local", password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const noName = await mintApiToken(initial, form({ name: "", scopes: ["catalog:read"] }));
  expect(noName.error).toBeTruthy();

  const badScope = await mintApiToken(
    initial,
    form({ name: "t", scopes: ["admin:everything"] })
  );
  expect(badScope.error).toBeTruthy();
  expect(await prisma.apiToken.count()).toBe(0);
});

test("list and revoke: revocation is immediate", async () => {
  await prisma.user.create({
    data: {
      email: "owner@test.local",
      name: "Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
  await expect(
    signIn({ error: null }, form({ email: "owner@test.local", password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const minted = await mintApiToken(initial, form({ name: "Short-lived", scopes: ["catalog:read"] }));
  expect(minted.token).toBeTruthy();

  const listed = await listApiTokens();
  expect(listed).toHaveLength(1);
  expect(listed[0].name).toBe("Short-lived");
  // The list never carries the plaintext.
  expect(JSON.stringify(listed)).not.toContain(minted.token!.slice("antq_v1_".length));

  await revokeApiToken({ error: null, token: null }, form({ id: listed[0].id }));
  const after = await prisma.apiToken.findUnique({ where: { id: listed[0].id } });
  expect(after?.revokedAt).not.toBeNull();

  const stillListed = await listApiTokens();
  expect(stillListed[0].revokedAt).not.toBeNull();
});

test("revoking without a session is rejected", async () => {
  await expect(revokeApiToken({ error: null, token: null }, form({ id: "any" }))).rejects.toThrow(
    ForbiddenError
  );
});
