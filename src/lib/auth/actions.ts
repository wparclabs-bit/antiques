"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { hashPassword, isLegacyHash, verifyPassword } from "@/lib/auth/password";
import {
  LOCKOUT_DURATION_MS,
  MAX_FAILED_SIGN_INS,
  MAX_NAME_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  SIGN_IN_LOCKOUT_MESSAGE,
  TOTP_CHALLENGE_PATH,
  TOTP_IDLE_STATE,
} from "@/lib/auth/constants";
import { buildOtpauthUri, generateTotpSecret, verifyTotpCode } from "@/lib/auth/totp";
import {
  createSession,
  destroySession,
  getPendingTotpSession,
  requireOwner,
  setSessionCookie,
} from "@/lib/auth/session";
import { bindLogger } from "@/lib/logger";
import { getRequestId } from "@/lib/request-id";

// Form actions return this so the page can show what went wrong.
export type AuthFormState = { error: string | null };

// A real-format hash of a password nobody uses. Compared against on the
// unknown-email path so sign-in takes the same scrypt time whether or not
// the email exists. Kept in the scrypt2 format so the burn matches the cost
// a known user pays — otherwise response timing would distinguish known
// emails from unknown ones.
const DUMMY_PASSWORD_HASH =
  "scrypt2$2978a6dc97c6c0f8eb8117bd3c46b0e2$b5dfe80010fa01cba6abad4e6a980855619cb1db9554138427deb38ef6f7f195ea92ed25270685c26bf22889c70833ac7083886e89aa30bfa24b0d7ea7115e5d";

// inviteFamilyMember also reports which account it created so the form can
// confirm success.
export type InviteFormState = {
  error: string | null;
  invitedEmail: string | null;
};

export async function signIn(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  // Phase 2: every sign-in attempt is logged with the request's correlation
  // id — lockouts and failures become greppable, successes attributable.
  const requestId = await getRequestId();
  const log = bindLogger("auth", requestId);

  const user = email
    ? await prisma.user.findUnique({ where: { email } })
    : null;

  // Locked accounts reject immediately, before any scrypt work: the cheap
  // path costs nothing and leaks nothing new (the caller already knew the
  // email). Timing no longer needs protecting on this path.
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    log.warn("signIn.locked", { email });
    return { error: SIGN_IN_LOCKOUT_MESSAGE };
  }

  if (!user) {
    // Unknown email: burn one scrypt verify so the response time matches a
    // real attempt, then fail with the deliberately vague message.
    log.warn("signIn.unknownEmail", { email });
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    return { error: "Invalid email or password." };
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    log.warn("signIn.badPassword", { email });
    await registerFailedSignIn(user);
    return { error: "Invalid email or password." };
  }

  // Success: the counters clear, and a legacy hash upgrades in place — the
  // upgrade is a favor to the row, never a gate. If the re-hash or the
  // persist fails, the family member still signs in and the row simply
  // stays legacy until the next successful login.
  await prisma.user.update({
    where: { id: user.id },
    data: { failedSignIns: 0, lockedUntil: null },
  });
  if (isLegacyHash(user.passwordHash)) {
    try {
      const upgraded = await hashPassword(password);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: upgraded },
      });
      log.info("signIn.hashUpgraded", { email });
    } catch {
      // Deliberately swallowed — see the comment above.
    }
  }

  // Phase 5 step 3: two-factor members prove possession of their
  // authenticator before the session activates — the half-open session
  // lands them on the code challenge, and only a verified code flips it.
  if (user.totpConfirmedAt && user.totpSecret) {
    log.info("signIn.totpPending", { email });
    setSessionCookie(await createSession(user.id, { totpPending: true }));
    redirect(TOTP_CHALLENGE_PATH);
  }

  log.info("signIn.success", { email });
  setSessionCookie(await createSession(user.id));
  redirect("/family");
}

async function registerFailedSignIn(user: {
  id: string;
  failedSignIns: number;
}): Promise<void> {
  const failedSignIns = user.failedSignIns + 1;
  if (failedSignIns >= MAX_FAILED_SIGN_INS) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS),
        failedSignIns: 0,
      },
    });
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { failedSignIns } });
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/family/login");
}

// ---------------------------------------------------------------------------
// Phase 5 step 3 (.scratch/phase-5/issues/03): optional TOTP two-factor
// sign-in, one member at a time. Enrollment is a two-step dance (secret
// minted and shown as a QR, then one live code confirms possession);
// disabling re-asks the password so a stolen tab cannot drop the lock.
// Decision D2: MFA is optional per family member — a lost phone must never
// halt the family trade, and the recovery path is the member's own password.
// ---------------------------------------------------------------------------

export type TotpEnrollmentState = {
  error: string | null;
  otpauthUri: string | null;
  qrSvg: string | null;
  secret: string | null;
  confirmed: boolean;
};

// TOTP_IDLE_STATE lives in constants.ts — a "use server" file may only
// export async functions (the build taught that again).

// The Settings Security card's status read. ConfirmedAt is null while an
// enrollment is mid-flight (secret stored, no live code verified yet) — the
// sign-in flow ignores unconfirmed secrets, so the card shows "setup in
// progress" rather than "on".
export async function getTotpStatus(): Promise<{
  enabled: boolean;
  pendingSetup: boolean;
  confirmedAt: Date | null;
}> {
  const sessionUser = await requireOwner();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: sessionUser.id },
    select: { totpSecret: true, totpConfirmedAt: true },
  });
  return {
    enabled: user.totpConfirmedAt !== null,
    pendingSetup: user.totpSecret !== null && user.totpConfirmedAt === null,
    confirmedAt: user.totpConfirmedAt,
  };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the useActionState wrapper's args; the mint step ignores both
export async function startTotpEnrollment(_prevState: TotpEnrollmentState, _formData: FormData): Promise<TotpEnrollmentState> {
  const sessionUser = await requireOwner();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: sessionUser.id },
    select: { email: true, totpConfirmedAt: true },
  });
  if (user.totpConfirmedAt) {
    return { ...TOTP_IDLE_STATE, error: "Two-factor sign-in is already on." };
  }
  const secret = generateTotpSecret();
  await prisma.user.update({
    where: { id: sessionUser.id },
    data: { totpSecret: secret, totpConfirmedAt: null },
  });
  const otpauthUri = buildOtpauthUri(secret, user.email);
  const qrSvg = await QRCode.toString(otpauthUri, { type: "svg", margin: 1 });
  return { error: null, otpauthUri, qrSvg, secret, confirmed: false };
}

export async function confirmTotpEnrollment(
  _prevState: TotpEnrollmentState,
  formData: FormData
): Promise<TotpEnrollmentState> {
  const sessionUser = await requireOwner();
  const code = String(formData.get("code") ?? "").trim();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: sessionUser.id },
    select: { totpSecret: true },
  });
  if (!user.totpSecret) {
    return { ...TOTP_IDLE_STATE, error: "Start the setup first." };
  }
  if (!verifyTotpCode(user.totpSecret, code)) {
    return {
      ...TOTP_IDLE_STATE,
      error:
        "That code is not right — check the newest number in your app and try again.",
    };
  }
  await prisma.user.update({
    where: { id: sessionUser.id },
    data: { totpConfirmedAt: new Date() },
  });
  revalidatePath("/family/settings");
  return { error: null, otpauthUri: null, qrSvg: null, secret: null, confirmed: true };
}

export async function disableTotp(
  _prevState: PasswordFormState,
  formData: FormData
): Promise<PasswordFormState> {
  const sessionUser = await requireOwner();
  const password = String(formData.get("password") ?? "");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: sessionUser.id },
    select: { passwordHash: true },
  });
  if (!(await verifyPassword(password, user.passwordHash))) {
    return {
      error: "Your password is not right — two-factor stays on.",
      message: null,
    };
  }
  await prisma.user.update({
    where: { id: sessionUser.id },
    data: { totpSecret: null, totpConfirmedAt: null },
  });
  revalidatePath("/family/settings");
  return { error: null, message: "Two-factor sign-in is off." };
}

// Sign out on every device, this one included — the safest reading of the
// button, since a stolen tab cannot survive it. The member signs back in
// (password, then their TOTP code if enrolled).
export async function signOutEverywhere(): Promise<void> {
  const sessionUser = await requireOwner();
  await prisma.session.deleteMany({ where: { userId: sessionUser.id } });
  await destroySession();
  redirect("/family/login");
}

// The half-open session's one purpose: verify the 6-digit code and activate.
// Wrong codes burn the same lockout counter as wrong passwords (5 → 15
// minutes), and a lockout drops the half-open session entirely.
export async function verifyTotpLogin(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const code = String(formData.get("code") ?? "").trim();
  const requestId = await getRequestId();
  const log = bindLogger("auth", requestId);

  const pending = await getPendingTotpSession();
  if (!pending) {
    return {
      error: "Your sign-in has expired — start again from the password step.",
    };
  }
  const user = await prisma.user.findUnique({ where: { id: pending.userId } });
  if (!user?.totpSecret || !user.totpConfirmedAt) {
    return {
      error: "Your sign-in has expired — start again from the password step.",
    };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    log.warn("totp.locked", { email: user.email });
    await prisma.session.delete({ where: { id: pending.sessionId } });
    return { error: SIGN_IN_LOCKOUT_MESSAGE };
  }
  if (!verifyTotpCode(user.totpSecret, code)) {
    log.warn("totp.badCode", { email: user.email });
    await registerFailedSignIn(user);
    // Wrong codes burn the same lockout counter as wrong passwords — and
    // when the fifth failure engages the lock, say so immediately and drop
    // the half-open session so the next visit starts from the password.
    const afterFailure = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { lockedUntil: true },
    });
    if (afterFailure.lockedUntil && afterFailure.lockedUntil > new Date()) {
      await prisma.session.delete({ where: { id: pending.sessionId } });
      log.warn("totp.lockoutEngaged", { email: user.email });
      return { error: SIGN_IN_LOCKOUT_MESSAGE };
    }
    return {
      error:
        "That code is not right — look at the newest number in your app and try again.",
    };
  }
  await prisma.$transaction([
    prisma.session.update({
      where: { id: pending.sessionId },
      data: { totpPending: false },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { failedSignIns: 0, lockedUntil: null },
    }),
  ]);
  log.info("totp.success", { email: user.email });
  redirect("/family");
}

// One role (ADR-0003): a family member invited through here is an Owner
// with full rights — there is no role to choose.
export async function inviteFamilyMember(
  _prevState: InviteFormState,
  formData: FormData
): Promise<InviteFormState> {
  await requireOwner();

  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter a valid email address.", invitedEmail: null };
  }
  if (name.length === 0) {
    return { error: "Enter a name for the new account.", invitedEmail: null };
  }
  if (password.length < 8) {
    return {
      error: "Choose a password of at least 8 characters.",
      invitedEmail: null,
    };
  }
  // Upper caps (batch A3): a name beyond 100 characters or a password beyond
  // 128 has no business in a family account, and an unbounded password let a
  // signed-in member hand the scrypt hasher an arbitrarily long input.
  if (name.length > MAX_NAME_LENGTH) {
    return { error: "Keep the name under 100 characters.", invitedEmail: null };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      error: "Keep the password under 128 characters.",
      invitedEmail: null,
    };
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return {
      error: "An account with this email already exists.",
      invitedEmail: null,
    };
  }

  await prisma.user.create({
    data: {
      email,
      name,
      passwordHash: await hashPassword(password),
    },
  });

  revalidatePath("/family");
  return { error: null, invitedEmail: email };
}

// ---------------------------------------------------------------------------
// Password management: two in-app paths that keep the emergency DB recipe
// (RUNBOOK) rare. Change your own needs the current password; resetting
// another member's signs their sessions out — which is the point of a reset.
// ---------------------------------------------------------------------------

export type PasswordFormState = { error: string | null; message: string | null };

export async function changePassword(
  _prevState: PasswordFormState,
  formData: FormData
): Promise<PasswordFormState> {
  const sessionUser = await requireOwner();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < MIN_PASSWORD_LENGTH) {
    return { error: "Choose a password of at least 8 characters.", message: null };
  }
  if (next.length > MAX_PASSWORD_LENGTH) {
    return { error: "Keep the password under 128 characters.", message: null };
  }
  if (next !== confirm) {
    return { error: "The two new passwords do not match.", message: null };
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: sessionUser.id },
  });
  if (!(await verifyPassword(current, user.passwordHash))) {
    return { error: "Your current password is not right.", message: null };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(next) },
  });
  return { error: null, message: "Password changed." };
}

export async function resetFamilyMemberPassword(
  _prevState: PasswordFormState,
  formData: FormData
): Promise<PasswordFormState> {
  const actor = await requireOwner();
  const userId = String(formData.get("userId") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < MIN_PASSWORD_LENGTH) {
    return { error: "Choose a password of at least 8 characters.", message: null };
  }
  if (next.length > MAX_PASSWORD_LENGTH) {
    return { error: "Keep the password under 128 characters.", message: null };
  }
  if (next !== confirm) {
    return { error: "The two new passwords do not match.", message: null };
  }
  if (userId === actor.id) {
    return {
      error: "That is your own account — use Change my password instead.",
      message: null,
    };
  }
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) {
    return { error: "That family member no longer exists.", message: null };
  }

  const passwordHash = await hashPassword(next);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { passwordHash } });
    // A reset that leaves the member signed in everywhere protects nobody —
    // the point is to strand the old password's sessions.
    await tx.session.deleteMany({ where: { userId: target.id } });
  });
  return {
    error: null,
    message: `Password reset for ${target.name} — hand it over in person. Their other sessions are signed out.`,
  };
}

// The member picker for the reset form (the caller filters out themselves).
export async function listFamilyMembers(): Promise<
  { id: string; name: string; email: string }[]
> {
  await requireOwner();
  return prisma.user.findMany({
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
}
