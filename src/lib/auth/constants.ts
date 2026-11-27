// Shared auth constants. Kept dependency-free so edge-level code (proxy.ts)
// can import them without pulling in the database client.
export const SESSION_COOKIE = "antiques_session";
// Phase 5 step 3: the half-open session (password verified, TOTP code
// pending) resolves its challenge here. Lives beside SESSION_COOKIE for the
// same edge-safe reason.
export const TOTP_CHALLENGE_PATH = "/family/login/totp";
// Sign-in lockout (batch A): 5 consecutive failed attempts lock the account
// for 15 minutes; the counter resets when the lock engages so a lock never
// extends itself. They live here rather than in actions.ts because a
// "use server" module may only export async functions.
export const SIGN_IN_LOCKOUT_MESSAGE =
  'Too many sign-in attempts. Try again in a few minutes.';
export const MAX_FAILED_SIGN_INS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

// Account-field caps shared by the invite form and the password forms.
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_NAME_LENGTH = 100;

// Phase 5 step 3: the Settings Security card's idle enrollment state. Lives
// here (not in actions.ts — a "use server" file may only export async
// functions) because the client card imports it as its useActionState seed.
export const TOTP_IDLE_STATE = {
  error: null,
  otpauthUri: null,
  qrSvg: null,
  secret: null,
  confirmed: false,
};
