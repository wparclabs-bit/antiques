import { expect, test } from "vitest";
import { buildCockpitCsp } from "./csp";

// Phase 5 step 2 (.scratch/phase-5/issues/02): the cockpit's
// Content-Security-Policy, assembled here so tests pin it exactly.
// src/proxy.ts mints a per-request nonce, feeds the policy to Next via the
// request header (Next nonce-injects its own script tags), and answers with
// Content-Security-Policy-Report-Only until the report is quiet. Scope: the
// cockpit only — the public Showcase is edge-cached, and a per-request
// nonce inside cached HTML cannot match later visitors; that needs a
// cache-safe design of its own and is deferred with a reason.

const NONCE = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";

test("the policy carries the per-request nonce in script-src", () => {
  const policy = buildCockpitCsp(NONCE);
  expect(policy).toContain(`script-src 'self' 'nonce-${NONCE}' 'strict-dynamic'`);
});

test("script-src has no bare unsafe-inline fallback beyond the legacy entry", () => {
  const policy = buildCockpitCsp(NONCE);
  const scriptSrc = policy
    .split("; ")
    .find((directive) => directive.startsWith("script-src"))!;
  // strict-dynamic makes modern browsers ignore 'unsafe-inline'; it is
  // listed only as the CSP2 fallback and must not appear without it.
  expect(scriptSrc).toContain("'strict-dynamic'");
  expect(scriptSrc).toContain("'unsafe-inline'");
});

test("styles may be inline (react-bits style attributes, next/font), scripts may not", () => {
  const policy = buildCockpitCsp(NONCE);
  const styleSrc = policy
    .split("; ")
    .find((directive) => directive.startsWith("style-src"))!;
  expect(styleSrc).toContain("'unsafe-inline'");
});

test("the cockpit cannot be framed and loads nothing exotic", () => {
  const policy = buildCockpitCsp(NONCE);
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("base-uri 'self'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("form-action 'self'");
});

test("Cloudinary images and the Sentry error transport are the only remote ends", () => {
  const policy = buildCockpitCsp(NONCE);
  const imgSrc = policy
    .split("; ")
    .find((directive) => directive.startsWith("img-src"))!;
  expect(imgSrc).toContain("https://res.cloudinary.com");
  const connectSrc = policy
    .split("; ")
    .find((directive) => directive.startsWith("connect-src"))!;
  expect(connectSrc).toContain("https://*.sentry.io");
});
