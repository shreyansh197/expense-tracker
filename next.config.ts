import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import bundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

// Content-Security-Policy is deliberately NOT here. It is set per request in
// src/proxy.ts, where there is a nonce to put in it; `contentSecurityPolicy()`
// with no argument emits a policy with neither the nonce nor 'strict-dynamic',
// and a second, nonce-less copy of the header defeats the one that has it.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  // Memoises components and values automatically, so a screen re-renders
  // only what actually changed. babel-plugin-react-compiler was installed
  // but never switched on.
  reactCompiler: true,
  experimental: {
    optimizePackageImports: ["date-fns"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  // Screens retired in the redesign. Old bookmarks, home-screen shortcuts and
  // links in emails still point at them, so send each to where its job lives
  // now instead of a 404.
  async redirects() {
    return [
      { source: "/expenses", destination: "/analytics", permanent: false },
      { source: "/category/:slug", destination: "/analytics", permanent: false },
      { source: "/settings/advanced", destination: "/settings", permanent: false },
      { source: "/landing", destination: "/", permanent: false },
      { source: "/login", destination: "/", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        source: "/favicon.ico",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
    ];
  },
};

export default withSentryConfig(withBundleAnalyzer(nextConfig), {
  // Suppress source map upload warnings when SENTRY_AUTH_TOKEN is not set
  silent: !process.env.SENTRY_AUTH_TOKEN,
  // Reports go through our own origin: no CSP host list to keep, and ad blockers leave them alone.
  tunnelRoute: "/monitoring",
  // Disable source map uploads when auth token is not configured
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
  },
});
