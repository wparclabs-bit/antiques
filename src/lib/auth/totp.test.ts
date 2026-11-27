import { expect, test } from "vitest";
import {
  base32Decode,
  buildOtpauthUri,
  generateTotpSecret,
  totpCodeAt,
  verifyTotpCode,
} from "./totp";

// Phase 5 step 3 (.scratch/phase-5/issues/03): a dependency-free TOTP
// (RFC 6238, SHA-1, 6 digits, 30-second steps — what every authenticator
// app speaks). Pinned against the RFC 6238 reference vectors: the secret is
// the ASCII string "12345678901234567890" (base32 GEZDGNBVGY3TQOJQ...) and
// the 6-digit codes are the last six digits of the RFC's 8-digit values.

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test.each([
  ["T=59", 59_000, "287082"],
  ["T=1111111109", 1_111_111_109_000, "081804"],
  ["T=1234567890", 1_234_567_890_000, "005924"],
  ["T=2000000000", 2_000_000_000_000, "279037"],
])("RFC 6238 vector %s verifies", (_name, nowMs, code) => {
  expect(verifyTotpCode(RFC_SECRET, code, { nowMs })).toBe(true);
});

test("a wrong code is rejected", () => {
  expect(verifyTotpCode(RFC_SECRET, "000000", { nowMs: 59_000 })).toBe(false);
});

test("one step of clock drift is accepted, two are not", () => {
  // The code minted for the step at T=59 stays valid one step later (±30 s
  // window) but expires two steps out.
  expect(verifyTotpCode(RFC_SECRET, "287082", { nowMs: 59_000 + 30_000 })).toBe(
    true
  );
  expect(
    verifyTotpCode(RFC_SECRET, "287082", { nowMs: 59_000 + 61_000 })
  ).toBe(false);
});

test("non-numeric or wrong-length codes are rejected without throwing", () => {
  expect(verifyTotpCode(RFC_SECRET, "28708", { nowMs: 59_000 })).toBe(false);
  expect(verifyTotpCode(RFC_SECRET, "28708a", { nowMs: 59_000 })).toBe(false);
  expect(verifyTotpCode(RFC_SECRET, "", { nowMs: 59_000 })).toBe(false);
});

test("an invalid base32 secret fails closed", () => {
  expect(verifyTotpCode("not!!base32", "287082", { nowMs: 59_000 })).toBe(
    false
  );
});

test("generateTotpSecret produces valid, unique base32 secrets", () => {
  const a = generateTotpSecret();
  const b = generateTotpSecret();
  expect(a).not.toBe(b);
  expect(a).toMatch(/^[A-Z2-7]+$/); // RFC 4648 alphabet, no padding
  expect(base32Decode(a)!.length).toBeGreaterThanOrEqual(20);
});

test("base32Decode rejects non-alphabet input", () => {
  expect(base32Decode("1!@#")).toBeNull();
  expect(base32Decode(RFC_SECRET)).not.toBeNull();
});

test("totpCodeAt reproduces the RFC vectors — the tests' oracle", () => {
  expect(totpCodeAt(RFC_SECRET, 59_000)).toBe("287082");
  expect(totpCodeAt(RFC_SECRET, 2_000_000_000_000)).toBe("279037");
});

test("the otpauth URI carries secret, issuer and the account label", () => {
  const uri = buildOtpauthUri(RFC_SECRET, "owner@antiques.local");
  expect(uri).toBe(
    "otpauth://totp/Antiques:owner%40antiques.local?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Antiques&algorithm=SHA1&digits=6&period=30"
  );
});
