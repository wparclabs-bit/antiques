import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";

// Fast HTTP-level routing for signed-out visitors (ADR-0004): the gate now
// covers only the /family cockpit — "/" is the public Showcase and needs no
// session. This only checks that a session cookie exists — the real session
// validation always happens on the server, in pages and Server Actions.
//
// Phase 2 (file 06 §2): every request also gets a correlation id — x-vercel-id
// when present, else a uuid — written into the request headers so every
// Server Action and page reads the same value, and echoed as X-Request-Id
// so a family report pins the exact log line.
export function proxy(request: NextRequest) {
  const requestId = request.headers.get("x-vercel-id") ?? crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;

  let response: NextResponse;
  if (!hasSessionCookie && pathname !== "/family/login") {
    response = NextResponse.redirect(new URL("/family/login", request.url));
  } else if (hasSessionCookie && pathname === "/family/login") {
    response = NextResponse.redirect(new URL("/family", request.url));
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export const config = {
  // Everything dynamic — static assets skip the edge hop.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
