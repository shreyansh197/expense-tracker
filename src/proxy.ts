import { NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy } from "./lib/server/csp";

// Routes that don't require authentication
const PUBLIC_PATHS = new Set([
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/login/verify-2fa",
  "/api/auth/refresh",
  "/api/auth/magic-link",
  "/api/auth/magic-link/verify",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/passkey/login-options",
  "/api/auth/passkey/login-verify",
  // Google OAuth
  "/api/auth/google",
  "/api/auth/google/callback",
  "/api/auth/google/exchange",
  "/api/invites/preview",   // GET — public preview of invite
  "/api/migrate/sync-code", // POST – legacy migration
  "/api/push/vapid-key",    // GET — public VAPID key for push subscribe
  "/api/push/send",         // POST — cron-triggered, secured by CRON_SECRET
  "/api/admin/push/health", // GET — cron/monitor, secured in-route by CRON_SECRET
  "/api/admin/maintenance",  // POST — daily cron, secured in-route by CRON_SECRET
]);

// Path prefixes that don't require auth
const PUBLIC_PREFIXES = [
  "/api/invites/", // accept flow (token in URL)
];

function isPublicApiRoute(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p) && pathname !== p);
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
    const response = NextResponse.next({ request: { headers } });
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
