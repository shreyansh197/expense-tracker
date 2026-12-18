import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireAuth, getClientIp } from "@/lib/server/guards";
import { audit } from "@/lib/server/audit";
import { hashIp, hashToken } from "@/lib/server/tokens";
import { clearRefreshTokenCookie, getRefreshTokenFromCookie } from "@/lib/server/cookies";

/**
 * Sign this device out. It works with or without a valid access token: the
 * access token lasts minutes, but the refresh cookie lasts 30 days, and it is
 * the cookie that keeps a device signed in. So the session is found from
 * either (or both), ended, and the cookie is always cleared. An unknown or
 * already-ended session is not an error: the person only wants to be out.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  const cookieToken = getRefreshTokenFromCookie(req);

  const sessionIds = new Set<string>();
  if (auth) sessionIds.add(auth.sessionId);
  let userId: string | undefined = auth?.userId;

  if (cookieToken) {
    const bySecret = await prisma.session.findFirst({
      where: { refreshTokenHash: hashToken(cookieToken) },
      select: { id: true, userId: true },
    });
    if (bySecret) {
      sessionIds.add(bySecret.id);
      userId ??= bySecret.userId;
    }
  }

  if (sessionIds.size > 0) {
    await prisma.session.updateMany({
      where: { id: { in: [...sessionIds] }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (userId) {
      await audit({
        userId,
        entityType: "session",
        entityId: [...sessionIds][0],
        action: "user.logout",
        ipHash: hashIp(getClientIp(req)),
      });
    }
  }

  const res = NextResponse.json({ ok: true });
  clearRefreshTokenCookie(res);
  return res;
}
