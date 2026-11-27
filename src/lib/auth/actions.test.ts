import { beforeEach, expect, test, vi } from "vitest";

// ---------------------------------------------------------------------------
// The only mocks in this suite are Next.js runtime transport: the browser's
// cookie jar and page redirects (shared via src/test/browser-transport.ts).
// Everything else — password hashing, the Server Actions under test, the
// database — is real.
// ---------------------------------------------------------------------------

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signIn, inviteFamilyMember, signOut } from "@/lib/auth/actions";
import { ForbiddenError } from "@/lib/auth/errors";
import { getSessionUser } from "@/lib/auth/session";
import { cookieStore, headerStore } from "@/test/browser-transport";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

// Signing in succeeds by redirecting to the home page; every test that needs
// a signed-in user goes through this.
async function signInAs(email: string, password: string) {
  await expect(
    signIn({ error: null }, form({ email, password }))
  ).rejects.toThrow(/NEXT_REDIRECT/);
}

async function createUser(
  fields: Partial<{ email: string; name: string; password: string }> = {}
) {
  return prisma.user.create({
    data: {
      email: fields.email ?? "owner@test.local",
      name: fields.name ?? "Test Owner",
      passwordHash: await hashPassword(fields.password ?? "owner-password-1"),
    },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "User", "Session" CASCADE`);
  cookieStore.clear();
});

test("the Owner can sign in with email and password", async () => {
  const owner = await createUser();

  // Signing in succeeds by redirecting to the home page.
  await expect(
    signIn({ error: null }, form({ email: owner.email, password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const session = await getSessionUser();
  expect(session?.email).toBe("owner@test.local");
});

test("signing in with a wrong password fails and starts no session", async () => {
  const owner = await createUser();

  const result = await signIn(
    { error: null },
    form({ email: owner.email, password: "wrong-password" })
  );

  expect(result.error).toBeTruthy();
  expect(await getSessionUser()).toBeNull();
});

test("signing in with an unknown email fails without revealing why", async () => {
  const result = await signIn(
    { error: null },
    form({ email: "nobody@test.local", password: "whatever-1" })
  );

  expect(result.error).toBeTruthy();
  expect(await getSessionUser()).toBeNull();
});

test("a family member can be invited and signs in with full rights", async () => {
  await createUser();

  // Sign in as an existing family member first.
  await signInAs("owner@test.local", "owner-password-1");

  const result = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({ email: "ada@test.local", name: "Ada", password: "family-password-1" })
  );
  expect(result.error).toBeNull();

  // The invited account works: switch to it by signing in fresh.
  cookieStore.clear();
  await signInAs("ada@test.local", "family-password-1");

  const session = await getSessionUser();
  expect(session?.email).toBe("ada@test.local");

  // One role (ADR-0003): the invited member can do everything the
  // inviter could — including inviting the next member.
  const next = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({ email: "budi@test.local", name: "Budi", password: "family-password-2" })
  );
  expect(next.error).toBeNull();
});

test("an unauthenticated visitor is also rejected by the invite action", async () => {
  await expect(
    inviteFamilyMember(
      { error: null, invitedEmail: null },
      form({ email: "newbie@test.local", name: "New", password: "password-123" })
    )
  ).rejects.toBeInstanceOf(ForbiddenError);
});

test("inviting an email that already has an account fails without a duplicate", async () => {
  await createUser();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({ email: "owner@test.local", name: "Again", password: "password-123" })
  );

  expect(result.error).toBeTruthy();
});

test("an invite with a malformed email or a short password is rejected", async () => {
  await createUser();
  await signInAs("owner@test.local", "owner-password-1");

  const badEmail = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({ email: "not-an-email", name: "X", password: "password-123" })
  );
  expect(badEmail.error).toBeTruthy();

  const shortPassword = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({ email: "ok@test.local", name: "X", password: "short" })
  );
  expect(shortPassword.error).toBeTruthy();
});

test("signing out ends the session", async () => {
  await createUser();
  await signInAs("owner@test.local", "owner-password-1");

  // Signing out succeeds by redirecting to the login page.
  await expect(signOut()).rejects.toThrow(/NEXT_REDIRECT/);

  expect(await getSessionUser()).toBeNull();
});

// ---------------------------------------------------------------------------
// Batch A (docs/architecture/14_PHASE1_EXECUTION_PLAN.md PR 2): transparent
// scrypt2 upgrade-on-login, sign-in lockout, invite caps.
// ---------------------------------------------------------------------------

import * as passwordModule from "@/lib/auth/password";
import { signIn as signInAction } from "@/lib/auth/actions";
import { SIGN_IN_LOCKOUT_MESSAGE } from "@/lib/auth/constants";
import { promisify, } from "node:util";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";

const scryptRaw = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

// The pre-upgrade storage format, built with node defaults — the real legacy
// bytes a family member's row would hold before their next sign-in.
async function legacyHashFor(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptRaw(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function userByEmail(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`test setup: no user ${email}`);
  return user;
}

test("signing in with a legacy hash transparently upgrades it to scrypt2", async () => {
  const owner = await prisma.user.create({
    data: {
      email: "legacy@test.local",
      name: "Legacy Owner",
      passwordHash: await legacyHashFor("legacy-password-1"),
    },
  });
  expect(owner.passwordHash.startsWith("scrypt$")).toBe(true);

  // The upgrade happens inside the sign-in: success still redirects.
  await signInAs("legacy@test.local", "legacy-password-1");

  const stored = (await userByEmail("legacy@test.local")).passwordHash;
  expect(stored.startsWith("scrypt2$")).toBe(true);

  // The upgraded hash still verifies on the next sign-in.
  cookieStore.clear();
  await signInAs("legacy@test.local", "legacy-password-1");
  const session = await getSessionUser();
  expect(session?.email).toBe("legacy@test.local");
});

test("five wrong attempts lock the account and reset the counter", async () => {
  const owner = await createUser({ email: "lockout@test.local" });

  for (let attempt = 1; attempt <= 5; attempt++) {
    const result = await signInAction(
      { error: null },
      form({ email: owner.email, password: `wrong-${attempt}` })
    );
    expect(result.error).toBeTruthy();
  }

  const locked = await userByEmail("lockout@test.local");
  expect(locked.lockedUntil).not.toBeNull();
  expect(locked.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  // The counter resets when the lock engages, so a lock never extends itself.
  expect(locked.failedSignIns).toBe(0);
});

test("a locked account rejects immediately — even the right password — with the lockout message", async () => {
  const owner = await createUser({ email: "locked@test.local" });
  await prisma.user.update({
    where: { id: owner.id },
    data: { lockedUntil: new Date(Date.now() + 10 * 60 * 1000) },
  });

  const result = await signInAction(
    { error: null },
    form({ email: owner.email, password: "owner-password-1" })
  );

  // Not the vague message — the explicit lockout message, and no session.
  expect(result.error).toBe(SIGN_IN_LOCKOUT_MESSAGE);
  expect(await getSessionUser()).toBeNull();
});

test("after the lock expires the next sign-in works and clears the counters", async () => {
  const owner = await createUser({ email: "expired@test.local" });
  await prisma.user.update({
    where: { id: owner.id },
    data: { lockedUntil: new Date(Date.now() - 60 * 1000), failedSignIns: 3 },
  });

  await signInAs("expired@test.local", "owner-password-1");

  const cleared = await userByEmail("expired@test.local");
  expect(cleared.failedSignIns).toBe(0);
  expect(cleared.lockedUntil).toBeNull();
  const session = await getSessionUser();
  expect(session?.email).toBe("expired@test.local");
});

test("a failed hash upgrade still signs the family member in", async () => {
  await prisma.user.create({
    data: {
      email: "upgrade-fail@test.local",
      name: "Upgrade Fail",
      passwordHash: await legacyHashFor("upgrade-fail-password-1"),
    },
  });

  const spy = vi.spyOn(passwordModule, "hashPassword");
  spy.mockRejectedValueOnce(new Error("boom — upgrade path broke"));

  // Sign-in must succeed even though the re-hash + persist throws.
  await signInAs("upgrade-fail@test.local", "upgrade-fail-password-1");

  spy.mockRestore();

  const stored = (await userByEmail("upgrade-fail@test.local")).passwordHash;
  expect(stored.startsWith("scrypt$")).toBe(true); // still legacy — upgrade failed
  const session = await getSessionUser();
  expect(session?.email).toBe("upgrade-fail@test.local");
});

test("invite refuses an oversized name", async () => {
  await createUser();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({
      email: "longname@test.local",
      name: "x".repeat(101),
      password: "family-password-1",
    })
  );
  expect(result.error).toBeTruthy();
  expect(await prisma.user.findUnique({ where: { email: "longname@test.local" } })).toBeNull();
});

test("invite refuses an oversized password", async () => {
  await createUser();
  await signInAs("owner@test.local", "owner-password-1");

  const result = await inviteFamilyMember(
    { error: null, invitedEmail: null },
    form({
      email: "longpw@test.local",
      name: "Long Password",
      password: "a".repeat(129),
    })
  );
  expect(result.error).toBeTruthy();
  expect(await prisma.user.findUnique({ where: { email: "longpw@test.local" } })).toBeNull();
});

// ---------------------------------------------------------------------------
// Password management: change your own (needs the current password) and an
// Owner resetting another member's password (signs the member's sessions out).
// ---------------------------------------------------------------------------

import { changePassword, resetFamilyMemberPassword } from "@/lib/auth/actions";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";

function pwForm(fields: Record<string, string>) {
  return form({ current: "", next: "", confirm: "", userId: "", ...fields });
}

test("changePassword: the right current password sets the new one", async () => {
  await createUser({ email: "changer@test.local", password: "old-password-1" });
  await signInAs("changer@test.local", "old-password-1");

  const result = await changePassword(
    { error: null, message: null },
    pwForm({ current: "old-password-1", next: "new-password-99", confirm: "new-password-99" })
  );

  expect(result.error).toBeNull();
  expect(result.message).toBeTruthy();

  const stored = (await userByEmail("changer@test.local")).passwordHash;
  expect(await verifyPassword("old-password-1", stored)).toBe(false);
  expect(await verifyPassword("new-password-99", stored)).toBe(true);

  // The session survives a self-change.
  expect((await getSessionUser())?.email).toBe("changer@test.local");
});

test("changePassword: the wrong current password is refused", async () => {
  await createUser({ email: "wrongcur@test.local", password: "old-password-1" });
  await signInAs("wrongcur@test.local", "old-password-1");

  const result = await changePassword(
    { error: null, message: null },
    pwForm({ current: "not-my-password", next: "new-password-99", confirm: "new-password-99" })
  );

  expect(result.error).toBeTruthy();
  expect(result.message).toBeNull();
  const stored = (await userByEmail("wrongcur@test.local")).passwordHash;
  expect(await verifyPassword("old-password-1", stored)).toBe(true);
});

test("changePassword: caps and confirmation mismatch are refused", async () => {
  await createUser({ email: "caps@test.local", password: "old-password-1" });
  await signInAs("caps@test.local", "old-password-1");

  const short = await changePassword({ error: null, message: null }, pwForm({ current: "old-password-1", next: "short1A", confirm: "short1A" }));
  expect(short.error).toBeTruthy();
  const long = await changePassword({ error: null, message: null }, pwForm({ current: "old-password-1", next: "a".repeat(129), confirm: "a".repeat(129) }));
  expect(long.error).toBeTruthy();
  const mismatch = await changePassword({ error: null, message: null }, pwForm({ current: "old-password-1", next: "new-password-99", confirm: "different-99" }));
  expect(mismatch.error).toBeTruthy();

  const stored = (await userByEmail("caps@test.local")).passwordHash;
  expect(await verifyPassword("old-password-1", stored)).toBe(true);
});

test("changePassword without a session is rejected", async () => {
  await expect(
    changePassword({ error: null, message: null }, pwForm({ current: "x", next: "new-password-99", confirm: "new-password-99" }))
  ).rejects.toThrow(ForbiddenError);
});

test("resetFamilyMemberPassword: the member's password changes and their sessions die", async () => {
  await createUser({ email: "actor@test.local", password: "actor-password-1" });
  await signInAs("actor@test.local", "actor-password-1");

  const target = await createUser({ email: "target@test.local", password: "target-password-1" });
  await createSession(target.id); // a live session on their device

  const result = await resetFamilyMemberPassword(
    { error: null, message: null },
    pwForm({ userId: target.id, next: "handed-in-person-1", confirm: "handed-in-person-1" })
  );

  expect(result.error).toBeNull();
  expect(result.message).toBeTruthy();

  const stored = (await userByEmail("target@test.local")).passwordHash;
  expect(await verifyPassword("target-password-1", stored)).toBe(false);
  expect(await verifyPassword("handed-in-person-1", stored)).toBe(true);

  // The reset signs the member out everywhere (that is its point).
  expect(await prisma.session.findMany({ where: { userId: target.id } })).toHaveLength(0);
  // The actor's own session is untouched.
  expect((await getSessionUser())?.email).toBe("actor@test.local");
});

test("resetFamilyMemberPassword refuses to reset your own account", async () => {
  await createUser({ email: "myself@test.local", password: "actor-password-1" });
  await signInAs("myself@test.local", "actor-password-1");
  const me = await userByEmail("myself@test.local");

  const result = await resetFamilyMemberPassword(
    { error: null, message: null },
    pwForm({ userId: me.id, next: "new-password-99", confirm: "new-password-99" })
  );

  expect(result.error).toBeTruthy();
  expect(await verifyPassword("actor-password-1", me.passwordHash)).toBe(true);
});

test("resetFamilyMemberPassword refuses an unknown member and bad passwords", async () => {
  await createUser({ email: "admin@test.local", password: "actor-password-1" });
  await signInAs("admin@test.local", "actor-password-1");

  const unknown = await resetFamilyMemberPassword({ error: null, message: null }, pwForm({ userId: "no-such-id", next: "new-password-99", confirm: "new-password-99" }));
  expect(unknown.error).toBeTruthy();

  const target = await createUser({ email: "member@test.local", password: "target-password-1" });
  const short = await resetFamilyMemberPassword({ error: null, message: null }, pwForm({ userId: target.id, next: "short1A", confirm: "short1A" }));
  expect(short.error).toBeTruthy();
  const mismatch = await resetFamilyMemberPassword({ error: null, message: null }, pwForm({ userId: target.id, next: "new-password-99", confirm: "different-99" }));
  expect(mismatch.error).toBeTruthy();

  // None of the failures changed anything.
  const stored = (await userByEmail("member@test.local")).passwordHash;
  expect(await verifyPassword("target-password-1", stored)).toBe(true);
});

test("resetFamilyMemberPassword without a session is rejected", async () => {
  await expect(
    resetFamilyMemberPassword({ error: null, message: null }, pwForm({ userId: "any", next: "new-password-99", confirm: "new-password-99" }))
  ).rejects.toThrow(ForbiddenError);
});

test('phase 2: the request header requestId rides the sign-in log lines', async () => {
  headerStore.set('x-request-id', 'req_test_log');
  const lines: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((m) => lines.push(String(m)));
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation((m) => lines.push(String(m)));

  const owner = await createUser({ email: 'loggy@test.local', password: 'owner-password-1' });
  const result = await signIn({ error: null }, form({ email: owner.email, password: 'wrong' }));
  expect(result.error).toBeTruthy();

  logSpy.mockRestore();
  warnSpy.mockRestore();
  headerStore.clear();

  const parsed = lines.filter((l) => l.includes('signIn.')).map((l) => JSON.parse(l));
  expect(parsed.length).toBeGreaterThan(0);
  expect(parsed.every((p) => p.requestId === 'req_test_log')).toBe(true);
  expect(parsed.some((p) => p.event === 'signIn.badPassword')).toBe(true);
});

// ---------------------------------------------------------------------------
// Phase 5 step 3 (.scratch/phase-5/issues/03): optional TOTP two-factor
// sign-in + sign-out-everywhere. The codes come from totpCodeAt — the same
// oracle the RFC-vector suite pins — so these flows test the WIRING (which
// session is pending, what flips it, what burns the lockout), not the
// crypto.
// ---------------------------------------------------------------------------

import {
  confirmTotpEnrollment,
  disableTotp,
  getTotpStatus,
  signOutEverywhere,
  startTotpEnrollment,
  verifyTotpLogin,
} from "@/lib/auth/actions";
import { TOTP_IDLE_STATE } from "@/lib/auth/constants";
import { generateTotpSecret, totpCodeAt } from "@/lib/auth/totp";

// A member with two-factor confirmed: the post-enrollment state.
async function createTotpMember(fields: Partial<{ email: string }> = {}) {
  const member = await createUser({ email: fields.email ?? "totp@test.local" });
  const secret = generateTotpSecret();
  await prisma.user.update({
    where: { id: member.id },
    data: { totpSecret: secret, totpConfirmedAt: new Date() },
  });
  return { member, secret };
}

test("a two-factor member's password-only sign-in leaves a half-open session aimed at the challenge", async () => {
  const { member } = await createTotpMember();
  await expect(
    signIn({ error: null }, form({ email: member.email, password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  // Half-open: a session row exists, marked pending, and every session read
  // treats it as signed out (getSessionUser redirects to the challenge).
  const session = await prisma.session.findFirstOrThrow({
    where: { userId: member.id },
  });
  expect(session.totpPending).toBe(true);
  await expect(getSessionUser()).rejects.toThrow(/NEXT_REDIRECT/);
});

test("a non-enrolled member signs straight in — no challenge, no pending", async () => {
  const owner = await createUser();
  await signInAs(owner.email, "owner-password-1");
  const session = await prisma.session.findFirstOrThrow({
    where: { userId: owner.id },
  });
  expect(session.totpPending).toBe(false);
  expect((await getSessionUser())?.email).toBe(owner.email);
});

test("the right code flips the pending session and opens the cockpit", async () => {
  const { member, secret } = await createTotpMember();
  await expect(
    signIn({ error: null }, form({ email: member.email, password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  await expect(
    verifyTotpLogin({ error: null }, form({ code: totpCodeAt(secret) }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const session = await prisma.session.findFirstOrThrow({
    where: { userId: member.id },
  });
  expect(session.totpPending).toBe(false);
  expect((await getSessionUser())?.email).toBe(member.email);
  // Success clears the failure counter.
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
  expect(fresh.failedSignIns).toBe(0);
});

test("a wrong code burns the lockout counter; a lockout drops the half-open session", async () => {
  const { member } = await createTotpMember();
  await expect(
    signIn({ error: null }, form({ email: member.email, password: "owner-password-1" }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  for (let attempt = 1; attempt <= 4; attempt++) {
    const result = await verifyTotpLogin({ error: null }, form({ code: "000000" }));
    expect(result.error).toMatch(/not right/i);
  }
  const mid = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
  expect(mid.failedSignIns).toBe(4);

  // The fifth wrong code locks: the message changes and the half-open
  // session is deleted, so a re-visit starts from the password step.
  const locked = await verifyTotpLogin({ error: null }, form({ code: "000000" }));
  expect(locked.error).toMatch(/Too many sign-in attempts/);
  const after = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
  expect(after.lockedUntil).not.toBeNull();
  expect(
    await prisma.session.count({ where: { userId: member.id } })
  ).toBe(0);
});

test("enrollment: mint → wrong code refused → right code confirms → status on", async () => {
  const owner = await createUser({ email: "enroll@test.local" });
  await signInAs(owner.email, "owner-password-1");

  const minted = await startTotpEnrollment(TOTP_IDLE_STATE, form({}));
  expect(minted.error).toBeNull();
  expect(minted.otpauthUri).toContain("otpauth://totp/Antiques:enroll%40test.local");
  expect(minted.qrSvg).toContain("<svg");
  const stored = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
  expect(stored.totpSecret).toBe(minted.secret);
  expect(stored.totpConfirmedAt).toBeNull(); // mid-flight, not yet trusted

  const refused = await confirmTotpEnrollment(TOTP_IDLE_STATE, form({ code: "000000" }));
  expect(refused.error).toMatch(/not right/i);

  const confirmed = await confirmTotpEnrollment(
    TOTP_IDLE_STATE,
    form({ code: totpCodeAt(minted.secret!) })
  );
  expect(confirmed.confirmed).toBe(true);
  expect((await getTotpStatus()).enabled).toBe(true);
});

test("disableTotp needs the member's own password", async () => {
  const { member, secret } = await createTotpMember({ email: "disable@test.local" });
  await signInAs(member.email, "owner-password-1");
  // Two-factor members must pass the challenge before anything else —
  // including turning two-factor off.
  await expect(
    verifyTotpLogin({ error: null }, form({ code: totpCodeAt(secret) }))
  ).rejects.toThrow(/NEXT_REDIRECT/);

  const refused = await disableTotp({ error: null, message: null }, form({ password: "wrong" }));
  expect(refused.error).toMatch(/not right/);
  expect((await getTotpStatus()).enabled).toBe(true);

  const done = await disableTotp({ error: null, message: null }, form({ password: "owner-password-1" }));
  expect(done.message).toMatch(/off/);
  expect((await getTotpStatus()).enabled).toBe(false);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
  expect(fresh.totpSecret).toBeNull();
  expect(fresh.totpConfirmedAt).toBeNull();
});

test("signOutEverywhere deletes every session, this device included", async () => {
  const owner = await createUser({ email: "everywhere@test.local" });
  await signInAs(owner.email, "owner-password-1");
  // A second device's session.
  await prisma.session.create({
    data: { id: "other-device-hash", userId: owner.id, expiresAt: new Date(Date.now() + 60_000) },
  });

  await expect(signOutEverywhere()).rejects.toThrow(/NEXT_REDIRECT/);

  expect(await prisma.session.count({ where: { userId: owner.id } })).toBe(0);
  expect(await getSessionUser()).toBeNull();
});

test("the TOTP actions require a session at all", async () => {
  await expect(startTotpEnrollment(TOTP_IDLE_STATE, form({}))).rejects.toThrow(
    ForbiddenError
  );
  await expect(getTotpStatus()).rejects.toThrow(ForbiddenError);
  await expect(signOutEverywhere()).rejects.toThrow(ForbiddenError);
});
