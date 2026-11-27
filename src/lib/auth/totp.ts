import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Phase 5 step 3 (.scratch/phase-5/issues/03): a dependency-free TOTP —
// RFC 6238, HMAC-SHA1, 6 digits, 30-second steps — exactly what Google
// Authenticator, Authy and friends speak. The RFC 6238 reference vectors
// (secret = ASCII "12345678901234567890") pin this module in totp.test.ts.

const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
// RFC 4648 base32, standard alphabet, no padding — authenticator apps
// accept lower-case on entry, so decoding normalizes.
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Uint8Array | null {
  const normalized = input.trim().toUpperCase().replace(/=+$/, "");
  if (!/^[A-Z2-7]+$/.test(normalized)) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of normalized) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(bytes);
}

// 20 secret bytes = 160 bits, the RFC's recommended strength.
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

function hotp(secretBytes: Uint8Array, counter: number): string {
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setBigUint64(0, BigInt(counter));
  const digest = createHmac("sha1", secretBytes)
    .update(new Uint8Array(buffer))
    .digest();
  // Dynamic truncation per RFC 4226 §5.3.
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

// Constant-time comparison once both sides are fixed-length ASCII.
function codesMatch(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// The code the server would expect right now — the test suite's oracle (it
// mirrors what the member's authenticator app displays for the same secret).
export function totpCodeAt(secretBase32: string, nowMs = Date.now()): string {
  const secretBytes = base32Decode(secretBase32);
  if (!secretBytes || secretBytes.length === 0) {
    throw new Error("totpCodeAt: invalid base32 secret");
  }
  return hotp(secretBytes, Math.floor(nowMs / (TOTP_STEP_SECONDS * 1000)));
}

// `window` = how many steps of clock drift to tolerate on either side —
// 1 means the previous and next 30-second codes also verify, which is what
// authenticator apps assume of every server.
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  options: { nowMs?: number; window?: number } = {}
): boolean {
  const nowMs = options.nowMs ?? Date.now();
  const window = options.window ?? 1;
  if (!/^\d{6}$/.test(code)) return false;
  const secretBytes = base32Decode(secretBase32);
  if (!secretBytes || secretBytes.length === 0) return false;
  const counter = Math.floor(nowMs / (TOTP_STEP_SECONDS * 1000));
  for (let drift = -window; drift <= window; drift++) {
    if (codesMatch(hotp(secretBytes, counter + drift), code)) return true;
  }
  return false;
}

// The URI an authenticator app photographs as a QR code. The label is
// "Antiques:<email>" with the separator colon raw (the otpauth convention)
// and the email itself URI-encoded so unusual addresses stay parseable; the
// issuer shows up as "Antiques" in the app's entry list.
export function buildOtpauthUri(secretBase32: string, accountEmail: string): string {
  const label = `Antiques:${encodeURIComponent(accountEmail)}`;
  const query = new URLSearchParams({
    secret: secretBase32,
    issuer: "Antiques",
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
