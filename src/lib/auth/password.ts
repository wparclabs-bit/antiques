import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options?: { maxmem?: number }
) => Promise<Buffer>;

const KEY_LENGTH = 64;

// Batch A (docs/architecture/14_PHASE1_EXECUTION_PLAN.md PR 2): the stored
// format now carries its parameters in the scheme name so the cost can rise
// again later without breaking old rows.
//
//   scrypt$<salt-hex>$<hash-hex>   — legacy: node defaults (N=16384, r=8, p=1)
//   scrypt2$<salt-hex>$<hash-hex>  — current: OWASP-aligned (N=2^16, r=8, p=1)
//
// 128 * N * r bytes of memory: legacy needs 16 MiB (fits Node's 32 MiB
// default cap), scrypt2 needs 64 MiB, so maxmem is raised to 96 MiB for the
// new scheme. Anything else fails closed — an unparseable hash is a row we
// cannot authenticate, not one we guess at.
const SCRYPT2_PARAMS = { N: 2 ** 16, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };

export type ScryptScheme = "scrypt" | "scrypt2";

// True when the stored hash predates the scrypt2 upgrade — the sign-in flow
// uses this to offer a transparent re-hash on a successful login.
export function isLegacyHash(stored: string): boolean {
  return stored.startsWith("scrypt$");
}

function parseStored(
  stored: string
): { scheme: ScryptScheme; salt: Buffer; expected: Buffer } | null {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" && scheme !== "scrypt2") return null;
  if (!saltHex || !hashHex) return null;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  // Hex parsing never throws but silently stops at bad characters; a length
  // of zero means the body was not hex at all.
  if (salt.length === 0 || expected.length === 0) return null;
  return { scheme, salt, expected };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH, SCRYPT2_PARAMS);
  return `scrypt2$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const parsed = parseStored(stored);
  if (!parsed) return false;

  const { scheme, salt, expected } = parsed;
  const hash =
    scheme === "scrypt2"
      ? await scrypt(password, salt, expected.length, SCRYPT2_PARAMS)
      : await scrypt(password, salt, expected.length);

  return hash.length === expected.length && timingSafeEqual(hash, expected);
}
