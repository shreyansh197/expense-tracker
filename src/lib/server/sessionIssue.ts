import type { Prisma } from "@prisma/client";
import { generateRefreshToken, hashToken, REFRESH_TOKEN_TTL_DAYS } from "@/lib/server/tokens";

/** A short, friendly label for a device, from its user-agent. */
export function parseDeviceName(ua: string): string {
  if (!ua) return "Unknown Device";
  if (ua.includes("iPhone")) return "iPhone";
  if (ua.includes("iPad")) return "iPad";
  if (ua.includes("Android")) return "Android Device";
  if (ua.includes("Windows")) return "Windows PC";
  if (ua.includes("Mac")) return "Mac";
  if (ua.includes("Linux")) return "Linux PC";
  return "Web Browser";
}

/**
 * The one place a sign-in turns into a device and a session. Password login,
 * the two-factor step, registration and Google sign-in all go through here,
 * so a rule changed once applies to all four.
 *
 * The device is matched by the browser's own id when it sends one, otherwise
 * by user-agent. An existing device's older sessions are ended: a fresh
 * sign-in replaces the last one on that device.
 */
export async function startSession(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    workspaceId: string;
    /** Raw `user-agent` header. */
    userAgent: string;
    /** The browser's own device id (`x-device-id`), if it sent one. */
    clientId?: string | null;
    ipHash: string | null;
  },
) {
  const ua = input.userAgent.slice(0, 512);
  const clientId = input.clientId ? input.clientId.slice(0, 64) : null;

  let device = await tx.device.findFirst({
    where: clientId
      ? { userId: input.userId, workspaceId: input.workspaceId, clientId, revokedAt: null }
      : { userId: input.userId, workspaceId: input.workspaceId, userAgent: ua, revokedAt: null },
  });

  if (device) {
    await tx.session.updateMany({
      where: { deviceId: device.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.device.update({ where: { id: device.id }, data: { lastActiveAt: new Date() } });
  } else {
    device = await tx.device.create({
      data: {
        userId: input.userId,
        workspaceId: input.workspaceId,
        clientId,
        name: parseDeviceName(ua),
        platform: "web",
        userAgent: ua,
      },
    });
  }

  const refreshTokenRaw = generateRefreshToken();
  const session = await tx.session.create({
    data: {
      userId: input.userId,
      deviceId: device.id,
      refreshTokenHash: hashToken(refreshTokenRaw),
      userAgent: ua,
      ipHash: input.ipHash,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    },
  });

  return { device, session, refreshTokenRaw };
}
