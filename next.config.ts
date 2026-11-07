import type { NextConfig } from "next";

// Pin the workspace root explicitly: a stray package-lock.json in the parent
// folder otherwise makes Next guess D:\WingAI\Projects and scatter build
// output into Antiques/Antiques/.next. npm scripts and Vercel both run with
// the project root as the working directory.
const projectRoot = process.cwd();

const nextConfig: NextConfig = {
  outputFileTracingRoot: projectRoot,
  cacheComponents: true,
  partialPrefetching: true,
  // Batch B (Security-Hardening.md): response headers on every route, each
  // with its reason. No CSP yet — Next's inline runtime needs a nonce design
  // task, deliberately deferred (see the hardening plan's Deferred list).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Clickjacking: the cockpit must never be framed by another site.
          { key: "X-Frame-Options", value: "DENY" },
          // The server's Content-Type is the truth; browsers must not sniff.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Other origins learn nothing about the paths visitors came from.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // HTTPS-only, remembered for two years across subdomains.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          // No page needs camera, microphone, or geolocation; declaring that
          // shrinks the surface if a dependency ever asks for one.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  experimental: {
    // Phone photos are several MB; the default 1MB Server Action limit would
    // reject them before the upload pipeline ever runs.
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  turbopack: {
    root: projectRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
