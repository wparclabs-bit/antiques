import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";

// Fast HTTP-level routing for signed-out visitors (ADR-0004): the gate now
// covers only the /family cockpit — "/" is the public Showcase and needs no
// session. This only checks that a session cookie exists — the real session
// validation always happens on the server, in pages and Server Actions.
export function proxy(request: NextRequest) {
  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;

  if (!hasSessionCookie && pathname !== "/family/login") {
    return NextResponse.redirect(new URL("/family/login", request.url));
  }
  if (hasSessionCookie && pathname === "/family/login") {
    return NextResponse.redirect(new URL("/family", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/family", "/family/:path*"],
};
