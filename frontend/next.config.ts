import type { NextConfig } from "next";

// The browser talks to /api/* on the same origin; Next proxies those calls to
// the Go backend (override with KENSHI_API_URL when the API lives elsewhere).
const apiOrigin = (process.env.KENSHI_API_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Self-contained server bundle for the production Docker image.
  output: "standalone",
  poweredByHeader: false,
  // Calm bank back-office defaults; keep inline styles/scripts untouched so
  // Mermaid, charts and Next hydration keep working.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // Keep the demo viewport clean (no floating dev badge over the mobile tab bar).
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
