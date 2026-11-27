import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { buildCockpitCsp } from "@/lib/security/csp";

// Fast HTTP-level routing for signed-out visitors (ADR-0004): the gate now
// covers only the /family cockpit — "/" is the public Showcase and needs no
// session. This only checks that a session cookie exists — the real session
// validation always happens on the server, in pages and Server Actions.
//
// Phase 2 (file 06 §2): every matched request also gets a correlation id —
// x-vercel-id when present, else a uuid — written into the request headers
// so every Server Action and page reads the same value, and echoed as
// X-Request-Id so a family report pins the exact log line.
//
// INCIDENT LESSON (2026-11-07): widening the matcher to all routes also
// widened the login redirect — anonymous visitors to "/" and /api/health
// were bounced to the login page. The gate is now pathname-scoped (only
// /family paths redirect) and pinned by src/proxy.test.ts.
//
// Phase 5 step 2 (.scratch/phase-5/issues/02): cockpit answers carry a
// Content-Security-Policy in REPORT-ONLY mode (violations land in the
// browser console; nothing is blocked yet). A per-request nonce is minted
// and delivered two ways: inside the policy itself, and as a
// content-security-policy REQUEST header — that copy is what Next.js reads
// to nonce-inject its own script tags. Scope: the cockpit only — the public
// Showcase is edge-cached and a per-request nonce inside cached HTML cannot
// match later visitors; a cache-safe showcase policy is deferred with that
// reason. Once the Owner's browse day reports a quiet console, this flips
// from Report-Only to enforcing (the ticket's second pass).
export function proxy(request: NextRequest) {
  const requestId = request.headers.get("x-vercel-id") ?? crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;
  const isCockpit = pathname === "/family" || pathname.startsWith("/family/");

  let cockpitCsp: string | null = null;
  if (isCockpit) {
    const nonce = crypto.randomUUID().replaceAll("-", "");
    cockpitCsp = buildCockpitCsp(nonce);
    // Next.js reads a content-security-policy REQUEST header and injects
    // the nonce into every script tag it renders for this document.
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("content-security-policy", cockpitCsp);
  }

  let response: NextResponse;
  if (isCockpit && !hasSessionCookie && pathname !== "/family/login") {
    response = NextResponse.redirect(new URL("/family/login", request.url));
  } else if (isCockpit && hasSessionCookie && pathname === "/family/login") {
    response = NextResponse.redirect(new URL("/family", request.url));
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  response.headers.set("X-Request-Id", requestId);
  if (cockpitCsp) {
    response.headers.set("Content-Security-Policy-Report-Only", cockpitCsp);
  }
  return response;
}

export const config = {
  // The cockpit (the gate) and the API (request IDs for every endpoint).
  // Static assets skip the edge hop; the public Showcase is not matched —
  // its logs fall back to x-vercel-id via getRequestId().
  matcher: ["/family", "/family/:path*", "/api/:path*"],
};
