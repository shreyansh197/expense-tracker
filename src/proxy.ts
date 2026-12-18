import { NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy } from "./lib/server/csp";
import {
  LANDING_PATH,
  LANDING_SURFACE,
  SURFACE_HEADER,
  isLandingPath,
  shouldRewriteToLanding,
} from "./lib/landing";

// Routes that don't require authentication
const PUBLIC_PATHS = new Set([
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/login/verify-2fa",
  "/api/auth/refresh",
  "/api/auth/logout",       // works from the refresh cookie alone: an offline or expired device must still be able to sign out
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/verify-email",  // GET from the link in the email: no session yet; the token is the proof
  // Google OAuth
  "/api/auth/google",
  "/api/auth/google/callback",
  "/api/auth/google/exchange",
  "/api/push/vapid-key",    // GET — public VAPID key for push subscribe
  "/api/push/send",         // POST — cron-triggered, secured by CRON_SECRET
  "/api/admin/push/health", // GET — cron/monitor, secured in-route by CRON_SECRET
  "/api/admin/maintenance",  // POST — daily cron, secured in-route by CRON_SECRET
]);

function isPublicApiRoute(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Only gate /api/* routes (let pages through — client-side auth handles UI)
  if (!pathname.startsWith("/api/")) {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    const csp = contentSecurityPolicy(nonce);
    const headers = new Headers(req.headers);
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
    // The public landing page: "/" on the bare domain (only when
    // NEXT_PUBLIC_LANDING_HOST names it; unset, nothing is rewritten), and
    // LANDING_PATH itself on any host. The header tells the root layout to
    // leave the app's providers out; it is always set or removed here, so a
    // client cannot choose it.
    const toLanding = shouldRewriteToLanding(req.nextUrl.hostname, pathname);
    if (toLanding || isLandingPath(pathname)) headers.set(SURFACE_HEADER, LANDING_SURFACE);
    else headers.delete(SURFACE_HEADER);
    const response = toLanding
      ? NextResponse.rewrite(new URL(LANDING_PATH, req.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });
    response.headers.set("Content-Security-Policy", csp);
    return response;
  }

  // Public API routes pass through
  if (isPublicApiRoute(pathname)) {
    return NextResponse.next();
  }

  // Protected API routes: require Authorization header presence.
  // Actual JWT verification happens in the route handler (via requireAuth).
  // This middleware is a fast-fail for missing tokens.
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|splash/|favicon.ico|manifest.json|sw.js).*)"],
};
