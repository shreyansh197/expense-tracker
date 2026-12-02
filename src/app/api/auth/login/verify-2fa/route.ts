import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { verifyTotp } from "@/lib/server/totp";
import { getClientIp } from "@/lib/server/guards";
import {
  signAccessToken,
  verify2FAChallenge,
  generateRefreshToken,
  hashToken,
  hashIp,
  REFRESH_TOKEN_TTL_DAYS,
} from "@/lib/server/tokens";
import { audit } from "@/lib/server/audit";
import { verify2FASchema } from "@/lib/validators";
import { rateLimit } from "@/lib/server/rateLimit";
import { setRefreshTokenCookie } from "@/lib/server/cookies";


/**
 * POST /api/auth/login/verify-2fa
 * Complete login after TOTP verification.
 * Body: { challengeToken: string, code: string }
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await rateLimit(`2fa:${hashIp(ip)}`, 5, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = verify2FASchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "challengeToken and valid code are required" },
      { status: 400 },
    );
  }

  const { challengeToken, code } = parsed.data;

  // Verify the signed challenge token to extract userId
  let userId: string;
  try {
    userId = await verify2FAChallenge(challengeToken);
  } catch {
    return NextResponse.json(
      { error: "Invalid or expired challenge. Please log in again." },
      { status: 401 },
    );
  }

  // Per-account cap: the per-IP limit above is trivially bypassed by rotating
  // addresses. The challenge token proves the password step already passed, so
  // outsiders cannot use this counter to lock a victim out.
  const userLimit = await rateLimit(`2fa-user:${userId}`, 5, 15 * 60_000);
  if (!userLimit.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(userLimit.retryAfter) } },
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      totpSecret: true,
      totpEnabledAt: true,
      deletedAt: true,
      recoveryCodes: true,
    },
  });

  if (!user || user.deletedAt || !user.totpEnabledAt || !user.totpSecret) {
    return NextResponse.json(
      { error: "Invalid request" },
      { status: 401 },
    );
  }

  // Try TOTP code first
  const validTotp = verifyTotp(user.totpSecret, code);
  const codeHash = hashToken(code);
  const validRecovery = !validTotp && user.recoveryCodes.includes(codeHash);

  if (!validTotp && !validRecovery) {
    return NextResponse.json(
      { error: "Invalid code" },
      { status: 401 },
    );
  }

  // Code is valid — complete the login (create device + session)
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { workspaceId: true, role: true },
  });

  if (!membership) {
    return NextResponse.json(
      { error: "No workspace found" },
      { status: 500 },
    );
  }

  const ua = (req.headers.get("user-agent") ?? "").slice(0, 512);
  const invalidChallenge = new Error("Invalid or already used code or challenge");
  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const challenge = await tx.verificationToken.updateMany({
        where: {
          userId: user.id,
          tokenHash: hashToken(challengeToken),
          type: "2fa_challenge",
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (challenge.count !== 1) throw invalidChallenge;

      if (validRecovery) {
        // Remove from the current array under PostgreSQL's row lock, not from a
        // stale snapshot that could resurrect another concurrently spent code.
        const consumed = await tx.$executeRaw`
        UPDATE users SET recovery_codes = array_remove(recovery_codes, ${codeHash})
        WHERE id = ${user.id}::uuid AND ${codeHash} = ANY(recovery_codes)
          AND deleted_at IS NULL AND totp_enabled_at IS NOT NULL
      `;
        if (consumed !== 1) throw invalidChallenge;
      }

      const clientId = (req.headers.get("x-device-id") ?? "").slice(0, 64) || null;

      // Match by clientId first (stable per-browser), fallback to UA only if no clientId
      let device = clientId
        ? await tx.device.findFirst({
          where: { userId: user.id, workspaceId: membership.workspaceId, clientId, revokedAt: null },
        })
        : await tx.device.findFirst({
          where: { userId: user.id, workspaceId: membership.workspaceId, userAgent: ua, revokedAt: null },
        });

      if (device) {
        // Revoke all existing sessions on this device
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
            userId: user.id,
            workspaceId: membership.workspaceId,
            clientId,
            name: parseDeviceName(ua),
            platform: "web",
            userAgent: ua,
          },
        });
      }

      const refreshTokenRaw = generateRefreshToken();
      const refreshTokenHash = hashToken(refreshTokenRaw);
      const expiresAt = new Date(
        Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );

      const session = await tx.session.create({
        data: {
          userId: user.id,
          deviceId: device.id,
          refreshTokenHash,
          userAgent: ua,
          ipHash: hashIp(
            getClientIp(req),
          ),
          expiresAt,
        },
      });

      return { device, session, refreshTokenRaw };
    });
  } catch (err) {
    if (err !== invalidChallenge) throw err;
    return NextResponse.json({ error: "Invalid or expired code or challenge. Please log in again." }, { status: 401 });
  }

  const accessToken = await signAccessToken({
    userId: user.id,
    sessionId: result.session.id,
    deviceId: result.device.id,
    workspaceId: membership.workspaceId,
  });

  await audit({
    userId: user.id,
    entityType: "user",
    entityId: user.id,
    action: "user.login",
    meta: { method: "password+totp" },
    ipHash: hashIp(
      getClientIp(req),
    ),
  });

  const workspaces = await prisma.membership.findMany({
    where: { userId: user.id },
    include: { workspace: { select: { id: true, name: true } } },
  });

  const res = NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl ?? null },
    workspaces: workspaces.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      role: m.role,
    })),
    activeWorkspaceId: membership.workspaceId,
    accessToken,
  });
  setRefreshTokenCookie(res, result.refreshTokenRaw);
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
