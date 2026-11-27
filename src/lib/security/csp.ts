// Phase 5 step 2 (.scratch/phase-5/issues/02): the cockpit's
// Content-Security-Policy, assembled here so tests pin it exactly.
// src/proxy.ts mints a per-request nonce, feeds the policy to Next via the
// request header (Next nonce-injects its own script tags), and answers with
// Content-Security-Policy-Report-Only until the report stays quiet — then
// the same policy flips to enforcing. Scope: the cockpit only — the public
// Showcase is edge-cached, and a per-request nonce inside cached HTML
// cannot match later visitors; a cache-safe design there is deferred with
// that reason (ROADMAP deferred-with-triggers).
export function buildCockpitCsp(nonce: string): string {
  return [
    "default-src 'self'",
    // strict-dynamic makes the per-request nonce the script gate; modern
    // browsers IGNORE 'self' and 'unsafe-inline' when strict-dynamic is
    // present — they are listed only as the CSP2-era fallback.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https: 'unsafe-inline'`,
    // react-bits and next/font ship inline style attributes and <style>
    // elements; blocking those would break the warm-archive look.
    "style-src 'self' 'unsafe-inline'",
    // Photos and scans come from Cloudinary's CDN; data: covers tiny
    // inline placeholders, blob: client-side image previews.
    "img-src 'self' https://res.cloudinary.com data: blob:",
    "font-src 'self' data:",
    // Sentry's browser error transport — inert until SENTRY_DSN exists,
    // harmless in the policy meanwhile.
    "connect-src 'self' https://*.sentry.io https://*.ingest.sentry.io",
    // The cockpit must never be framed (Batch B's X-Frame-Options carries
    // the same message; frame-ancestors is the modern directive).
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
}
