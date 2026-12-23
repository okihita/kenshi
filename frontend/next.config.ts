import type { NextConfig } from "next";

// The browser talks to /api/* on the same origin; Next proxies those calls to
// the Go backend (override with KENSHI_API_URL when the API lives elsewhere).
const apiOrigin = (process.env.KENSHI_API_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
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
