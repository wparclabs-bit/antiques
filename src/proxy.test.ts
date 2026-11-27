import { expect, test } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

// Regression pin for the 2026-11-07 incident: widening the matcher also
// widened the login redirect, bouncing anonymous visitors away from the
// public Showcase and /api/health. The gate is pathname-scoped; these pins
// keep it that way.

function request(path: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(`https://antiques-nine.vercel.app${path}`, {
    headers,
  });
}

test("an anonymous visitor reaches the public Showcase — no redirect", () => {
  const response = proxy(request("/"));
  expect(response.headers.get("x-request-id")).toBeTruthy();
  expect(response.headers.get("location")).toBeNull();
});

test("an anonymous caller reaches /api/health — no redirect", () => {
  const response = proxy(request("/api/health"));
  expect(response.headers.get("x-request-id")).toBeTruthy();
  expect(response.headers.get("location")).toBeNull();
});

test("an anonymous cockpit visit redirects to the login page", () => {
  const response = proxy(request("/family"));
  expect(response.headers.get("location")).toContain("/family/login");
});

test("a signed-in cockpit visit passes through with the request id", () => {
  const response = proxy(request("/family", "antiques_session=tok"));
  expect(response.headers.get("x-request-id")).toBeTruthy();
  expect(response.headers.get("location")).toBeNull();
});

// Phase 5 step 2 (.scratch/phase-5/issues/02): cockpit answers carry a
// Content-Security-Policy in report-only mode. Scope is the cockpit only —
// the public Showcase is edge-cached and a per-request nonce cannot match
// cached HTML, so its CSP needs a cache-safe design and is deferred.
test("cockpit responses carry the report-only CSP with a per-request nonce", () => {
  const response = proxy(request("/family", "antiques_session=tok"));
  const reportOnly = response.headers.get(
    "content-security-policy-report-only"
  );
  expect(reportOnly).toBeTruthy();
  expect(reportOnly).toMatch(/'nonce-[0-9a-f]{32}'/);
  expect(reportOnly).toContain("'strict-dynamic'");
  expect(reportOnly).toContain("frame-ancestors 'none'");
});

test("the report-only CSP rides the login page and redirects too", () => {
  const redirected = proxy(request("/family")); // anonymous → redirect
  expect(redirected.headers.get("location")).toContain("/family/login");
  expect(redirected.headers.get("content-security-policy-report-only")).toMatch(
    /'nonce-[0-9a-f]{32}'/
  );
});

test("the public Showcase and API answers carry no CSP header", () => {
  expect(
    proxy(request("/")).headers.get("content-security-policy-report-only")
  ).toBeNull();
  expect(
    proxy(request("/api/health")).headers.get(
      "content-security-policy-report-only"
    )
  ).toBeNull();
});
