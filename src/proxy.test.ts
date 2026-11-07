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
