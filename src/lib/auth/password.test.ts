import { expect, test } from "vitest";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { hashPassword, isLegacyHash, verifyPassword } from "@/lib/auth/password";

// Pure suite, no database: hashing in, verify out. The legacy-format hash is
// built here with node:crypto defaults (N=16384, r=8, p=1) — exactly what the
// pre-upgrade password.ts used to store — so the tests pin the real legacy
// format, not a copy of the implementation's constants.
const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

async function legacyHash(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

test("a legacy scrypt hash verifies with the right password", async () => {
  const stored = await legacyHash("old-family-password");
  expect(await verifyPassword("old-family-password", stored)).toBe(true);
});

test("a scrypt2 hash verifies with the right password", async () => {
  const stored = await hashPassword("new-family-password");
  expect(await verifyPassword("new-family-password", stored)).toBe(true);
});

test("the wrong password fails for both formats", async () => {
  const legacy = await legacyHash("correct-horse");
  const modern = await hashPassword("correct-horse");
  expect(await verifyPassword("wrong", legacy)).toBe(false);
  expect(await verifyPassword("wrong", modern)).toBe(false);
});

test("malformed stored hashes fail closed", async () => {
  for (const garbage of [
    "",
    "not-a-hash",
    "md5$abcdef$123456",
    "scrypt$",
    "scrypt2$",
    "scrypt$onlysalt",
    "scrypt2$zz$zz", // scheme right, body not hex
    "scrypt$abcdef$zz",
  ]) {
    expect(await verifyPassword("anything", garbage)).toBe(false);
  }
});

test("hashPassword emits the scrypt2$ format", async () => {
  const stored = await hashPassword("whatever-1");
  expect(stored.startsWith("scrypt2$")).toBe(true);
  const [, saltHex, hashHex] = stored.split("$");
  expect(saltHex).toMatch(/^[0-9a-f]{32}$/); // 16-byte salt
  expect(hashHex).toMatch(/^[0-9a-f]{128}$/); // 64-byte key
});

test("isLegacyHash distinguishes the formats and rejects garbage", () => {
  expect(isLegacyHash("scrypt$abcdef$1234")).toBe(true);
  expect(isLegacyHash("scrypt2$abcdef$1234")).toBe(false);
  expect(isLegacyHash("")).toBe(false);
  expect(isLegacyHash("not-a-hash")).toBe(false);
});
