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
