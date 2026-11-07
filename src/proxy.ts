import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";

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
export function proxy(request: NextRequest) {
  const requestId = request.headers.get("x-vercel-id") ?? crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;
  const isCockpit = pathname === "/family" || pathname.startsWith("/family/");

  let response: NextResponse;
  if (isCockpit && !hasSessionCookie && pathname !== "/family/login") {
    response = NextResponse.redirect(new URL("/family/login", request.url));
  } else if (isCockpit && hasSessionCookie && pathname === "/family/login") {
    response = NextResponse.redirect(new URL("/family", request.url));
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export const config = {
  // The cockpit (the gate) and the API (request IDs for every endpoint).
  // Static assets skip the edge hop; the public Showcase is not matched —
  // its logs fall back to x-vercel-id via getRequestId().
  matcher: ["/family", "/family/:path*", "/api/:path*"],
};
