import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, TOTP_CHALLENGE_PATH } from "@/lib/auth/constants";
import { ForbiddenError } from "@/lib/auth/errors";

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export type SessionUser = {
  id: string;
  email: string;
  name: string;
};

// The browser holds a random token in a cookie; the database only ever sees
// its SHA-256 hash, so a database leak does not leak usable sessions.
function tokenToSessionId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(
  userId: string,
  options: { totpPending?: boolean } = {}
): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await prisma.session.create({
    data: {
      id: tokenToSessionId(token),
      userId,
      expiresAt,
      totpPending: options.totpPending ?? false,
    },
  });
  return token;
}

// Who is asking? Used by pages and Server Actions alike.
export async function getSessionUser(): Promise<SessionUser | null> {
  // Every session check is per-request work — the clock in the expiry
  // comparison below must never be evaluated while prerendering a static
  // shell (cacheComponents), so declare the dynamic boundary first.
  await connection();

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { id: tokenToSessionId(token) },
    include: { user: true },
  });
  if (!session) return null;

  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } });
    return null;
  }

  // Phase 5 step 3: between a verified password and the TOTP code the
  // session is half-open — treat it as signed out everywhere. Wherever the
  // half-open user surfaces (a cockpit page, an action), send them to the
  // challenge instead of the plain login so they finish what they started.
  if (session.totpPending) {
    redirect(TOTP_CHALLENGE_PATH);
  }

  const { user } = session;
  return { id: user.id, email: user.email, name: user.name };
}

// The TOTP challenge's own view of the world (Phase 5 step 3): the session
// only counts when it is genuinely pending — a fully-activated session or
// no session at all returns null and the challenge page routes elsewhere.
// Unlike getSessionUser this never redirects, so the challenge can decide.
export async function getPendingTotpSession(): Promise<{
  userId: string;
  sessionId: string;
} | null> {
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { id: tokenToSessionId(token) },
  });
  if (!session || session.expiresAt < new Date() || !session.totpPending) {
    return null;
  }
  return { userId: session.userId, sessionId: session.id };
}

export async function setSessionCookie(token: string) {
  (await cookies()).set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    // Secure cookies need HTTPS; local development runs on http://localhost.
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { id: tokenToSessionId(token) } });
  }
  jar.delete(SESSION_COOKIE);
}

// Guards used by Server Actions: an action that must not run for the current
// caller throws instead of returning, so the rejection cannot be ignored.
// One role only (ADR-0003): every account is an Owner, so both guards are
// the same check — signed in. requireOwner keeps its name because "this is
// family business" reads truer than "this needs a session" at the call site.
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new ForbiddenError("You must be signed in to do that.");
  }
  return user;
}

export async function requireOwner(): Promise<SessionUser> {
  return requireUser();
}
