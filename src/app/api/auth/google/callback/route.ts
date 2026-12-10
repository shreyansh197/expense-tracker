import { NextRequest, NextResponse } from "next/server";
import { SignJWT } from "jose";
import { prisma } from "@/lib/server/prisma";
import { getClientIp } from "@/lib/server/guards";
import {
  signAccessToken,
  sign2FAChallenge,
  generateRefreshToken,
  hashToken,
  hashIp,
  REFRESH_TOKEN_TTL_DAYS,
} from "@/lib/server/tokens";
import { audit } from "@/lib/server/audit";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { setRefreshTokenCookie } from "@/lib/server/cookies";

/** Google answers in well under a second; past this, give up and say so. */
const GOOGLE_TIMEOUT_MS = 10_000;


function getJwtSecret(): Uint8Array {
  const raw = process.env.JWT_SECRET;
  if (!raw || raw.length < 32) throw new Error("JWT_SECRET must be set");
  return new TextEncoder().encode(raw);
}

/** Thrown inside the link transaction when an unverified password account owns the email. */
const UNVERIFIED_ACCOUNT = "UNVERIFIED_ACCOUNT";

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface GoogleUserInfo {
  id: string;
  email: string;
  name?: string;
  verified_email?: boolean;
  picture?: string;
}

/**
 * GET /api/auth/google/callback
 * Handles the OAuth callback from Google.
 */
export async function GET(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;

  try {
    const { searchParams } = req.nextUrl;
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const errorParam = searchParams.get("error");

    if (errorParam) {
      return NextResponse.redirect(`${baseUrl}/?error=google_denied`);
    }

    // Verify CSRF state
    const storedState = req.cookies.get("_oauth_state")?.value;
    if (!state || !storedState || state !== storedState) {
      return NextResponse.redirect(`${baseUrl}/?error=oauth_state_mismatch`);
    }

    if (!code) {
      return NextResponse.redirect(`${baseUrl}/?error=oauth_no_code`);
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return NextResponse.redirect(`${baseUrl}/?error=google_not_configured`);
    }

    const redirectUri = `${baseUrl}/api/auth/google/callback`;

    // Exchange authorization code for Google access token
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }).toString(),
      // A provider that never answers must not hold the sign-in open.
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });

    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error("[google/callback] token exchange failed", tokenData);
      return NextResponse.redirect(`${baseUrl}/?error=oauth_token_exchange`);
    }

    // Fetch Google user profile
    const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });
    const googleUser = (await userRes.json()) as GoogleUserInfo;
    if (!userRes.ok || !googleUser.email) {
      return NextResponse.redirect(`${baseUrl}/?error=oauth_user_info`);
    }
    // An unverified Google email proves nothing about who owns the address.
    if (googleUser.verified_email !== true) {
      return NextResponse.redirect(`${baseUrl}/?error=oauth_email_unverified`);
    }

    const ua = (req.headers.get("user-agent") ?? "").slice(0, 512);
    const ipHash = hashIp(
      getClientIp(req),
    );

    const result = await prisma.$transaction(async (tx) => {
      // 1. Try to find existing user by googleId
      let dbUser = await tx.user.findUnique({
        where: { googleId: googleUser.id },
        select: { id: true, email: true, name: true, avatarUrl: true, deletedAt: true, totpEnabledAt: true },
      });

      // 2. Fallback: find by email (link existing email/password account)
      if (!dbUser) {
        const byEmail = await tx.user.findUnique({
          where: { email: googleUser.email.toLowerCase() },
          select: { id: true, email: true, name: true, avatarUrl: true, deletedAt: true, emailVerifiedAt: true, totpEnabledAt: true },
        });
        if (byEmail && !byEmail.deletedAt) {
          // Password sign-up never verifies the address, so anyone could have
          // pre-registered this email. Linking would hand the real owner an
          // account the attacker already holds credentials for.
          if (!byEmail.emailVerifiedAt) throw new Error(UNVERIFIED_ACCOUNT);
          await tx.user.update({
            where: { id: byEmail.id },
            data: {
              googleId: googleUser.id,
              ...(googleUser.picture && !byEmail.avatarUrl ? { avatarUrl: googleUser.picture } : {}),
            },
          });
          dbUser = byEmail;
        }
      }

      let workspaceId: string;

      if (!dbUser || dbUser.deletedAt) {
        // 3. New user — create user + workspace + membership + settings
        const created = await tx.user.create({
          data: {
            email: googleUser.email.toLowerCase(),
            name: googleUser.name || "",
            googleId: googleUser.id,
            emailVerifiedAt: new Date(),
            avatarUrl: googleUser.picture || null,
          },
          select: { id: true, email: true, name: true, avatarUrl: true },
        });
        dbUser = { ...created, deletedAt: null, totpEnabledAt: null };

        const ws = await tx.workspace.create({
          data: { name: "My Expenses", ownerId: dbUser.id },
        });
        workspaceId = ws.id;

        await tx.membership.create({
          data: { userId: dbUser.id, workspaceId, role: "OWNER" },
        });
        await tx.workspaceSettings.create({
          data: {
            workspaceId,
            salary: 0,
            currency: "INR",
            categories: DEFAULT_CATEGORIES,
          },
        });
      } else {
        // 4. Existing user — refresh avatar from Google and get primary workspace
        if (googleUser.picture && googleUser.picture !== dbUser.avatarUrl) {
          await tx.user.update({
            where: { id: dbUser.id },
            data: { avatarUrl: googleUser.picture },
          });
          dbUser = { ...dbUser, avatarUrl: googleUser.picture };
        }

        if (dbUser.totpEnabledAt) {
          return { requires2FA: true as const, userId: dbUser.id };
        }

        const membership = await tx.membership.findFirst({
          where: { userId: dbUser.id },
          orderBy: { createdAt: "asc" },
          select: { workspaceId: true },
        });
        if (!membership) throw new Error("No workspace found for user");
        workspaceId = membership.workspaceId;
      }

      // 5. Create or reuse device
      let device = await tx.device.findFirst({
        where: { userId: dbUser.id, workspaceId, userAgent: ua, revokedAt: null },
      });

      if (device) {
        await tx.session.updateMany({
          where: { deviceId: device.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.device.update({
          where: { id: device.id },
          data: { lastActiveAt: new Date() },
        });
      } else {
        device = await tx.device.create({
          data: {
            userId: dbUser.id,
            workspaceId,
            name: parseDeviceName(ua),
            platform: "web",
            userAgent: ua,
          },
        });
      }

      // 6. Create session
      const refreshTokenRaw = generateRefreshToken();
      const expiresAt = new Date(
        Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );
      const session = await tx.session.create({
        data: {
          userId: dbUser.id,
          deviceId: device.id,
          refreshTokenHash: hashToken(refreshTokenRaw),
          userAgent: ua,
          ipHash,
          expiresAt,
        },
      });

      // 7. Fetch all workspaces
      const memberships = await tx.membership.findMany({
        where: { userId: dbUser.id },
        include: { workspace: { select: { id: true, name: true } } },
      });

      return { dbUser, device, session, refreshTokenRaw, workspaceId, memberships };
    });

    if (result.requires2FA) {
      const challengeToken = await sign2FAChallenge(result.userId);
      return oauthCompletionResponse(baseUrl, { requires2FA: true, challengeToken });
    }

    const accessToken = await signAccessToken({
      userId: result.dbUser.id,
      sessionId: result.session.id,
      deviceId: result.device.id,
      workspaceId: result.workspaceId,
    });

    await audit({
      userId: result.dbUser.id,
      entityType: "user",
      entityId: result.dbUser.id,
      action: "user.login",
      meta: { method: "google" },
      ipHash,
    });

    // 8. Sign short-lived temp token containing full auth payload
    const tempPayload = {
      user: {
        id: result.dbUser.id,
        email: result.dbUser.email,
        name: result.dbUser.name,
        avatarUrl: result.dbUser.avatarUrl ?? null,
      },
      accessToken,
      refreshToken: result.refreshTokenRaw,
      workspaces: result.memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        role: m.role,
      })),
      activeWorkspaceId: result.workspaceId,
    };

    const res = await oauthCompletionResponse(baseUrl, tempPayload);
    setRefreshTokenCookie(res, result.refreshTokenRaw);

    return res;
  } catch (err) {
    console.error("[google/callback]", err);
    const message = err instanceof Error ? err.message : String(err);
    if (message === UNVERIFIED_ACCOUNT) {
      return NextResponse.redirect(`${baseUrl}/?error=oauth_account_exists`);
    }
    // Only fixed, server-defined codes are forwarded — never raw error text.
    const detail =
      message.includes("JWT_SECRET") ? "jwt_config" :
      message.includes("connect") || message.includes("ECONNREFUSED") ? "db_unavailable" :
      message.includes("does not exist") || message.includes("column") ? "db_schema" :
      message.includes("No workspace") ? "no_workspace" :
      "unknown";
    return NextResponse.redirect(`${baseUrl}/?error=oauth_internal&detail=${detail}`);
  }
}

async function oauthCompletionResponse(baseUrl: string, data: object) {
  const tempToken = await new SignJWT({ data })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("oauth-temp")
    .setExpirationTime("5m")
    .sign(getJwtSecret());
  const res = NextResponse.redirect(`${baseUrl}/auth/complete`);
  res.cookies.delete("_oauth_state");
  res.cookies.set("_oauth_tmp", tempToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 300,
    path: "/",
  });
  return res;
}

function parseDeviceName(ua: string): string {
  if (!ua) return "Unknown Device";
  if (ua.includes("iPhone")) return "iPhone";
  if (ua.includes("iPad")) return "iPad";
  if (ua.includes("Android")) return "Android Device";
  if (ua.includes("Windows")) return "Windows PC";
  if (ua.includes("Mac")) return "Mac";
  if (ua.includes("Linux")) return "Linux PC";
  return "Web Browser";
}
