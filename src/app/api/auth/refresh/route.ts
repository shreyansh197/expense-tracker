import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { getClientIp } from "@/lib/server/guards";
import {
  signAccessToken,
  generateRefreshToken,
  hashToken,
  hashIp,
  REFRESH_TOKEN_TTL_DAYS,
} from "@/lib/server/tokens";
import { refreshSchema } from "@/lib/validators";
import { setRefreshTokenCookie, getRefreshTokenFromCookie, clearRefreshTokenCookie } from "@/lib/server/cookies";
import { ensureSyncColumns } from "@/lib/server/ensureSyncColumns";

/** How long a just-rotated token still buys an access token (racing tabs, retries). */
const GRACE_MS = 60_000;

type LiveSession = { id: string; userId: string; deviceId: string; device: { workspaceId: string } };

function accessFor(s: LiveSession): Promise<string> {
  return signAccessToken({
    userId: s.userId,
    sessionId: s.id,
    deviceId: s.deviceId,
    workspaceId: s.device.workspaceId,
  });
}

async function findRotation(prevHash: string): Promise<{ sessionId: string; rotatedAt: Date } | null> {
  try {
    const rows = await prisma.$queryRawUnsafe<{ session_id: string; rotated_at: Date }[]>(
      `SELECT session_id, rotated_at FROM session_rotations WHERE prev_hash = $1 LIMIT 1`,
      prevHash,
    );
    return rows[0] ? { sessionId: rows[0].session_id, rotatedAt: rows[0].rotated_at } : null;
  } catch {
    return null; // table not there yet: behave as before
  }
}

async function liveSession(id: string): Promise<LiveSession | null> {
  const s = await prisma.session.findFirst({
    where: { id, revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      userId: true,
      deviceId: true,
      user: { select: { deletedAt: true } },
      device: { select: { workspaceId: true, revokedAt: true } },
    },
  });
  if (!s || s.user.deletedAt || s.device.revokedAt) return null;
  return s;
}

/** End one session (the token's own family) and nothing else. */
async function revokeSession(sessionId: string) {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}


export async function POST(req: NextRequest) {
  // Read refresh token from httpOnly cookie first, fall back to body for backwards compatibility
  let refreshTokenValue = getRefreshTokenFromCookie(req);

  if (!refreshTokenValue) {
    // Backwards compatibility: read from body during migration period
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      body = null;
    }

    // No cookie and no usable token in the body means there is no session to refresh.
    // That is a 401, not a 400: clients treat 401/403 as "signed out" but 400 as a
    // transient error, which left expired devices looking signed in while sync
    // silently stopped (no access token → no pushes or pulls).
    const parsed = refreshSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "No refresh token" },
        { status: 401 },
      );
    }
    refreshTokenValue = parsed.data.refreshToken;
  }

  const tokenHash = hashToken(refreshTokenValue);
  await ensureSyncColumns();

  // Find the matching session
  const session = await prisma.session.findFirst({
    where: {
      refreshTokenHash: tokenHash,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      user: { select: { id: true, deletedAt: true } },
      device: { select: { id: true, workspaceId: true, revokedAt: true } },
    },
  });

  if (!session || session.user.deletedAt || session.device.revokedAt) {
    // Not the current token. Was it one this server issued and then rotated?
    const rotated = await findRotation(tokenHash);
    if (rotated && Date.now() - rotated.rotatedAt.getTime() <= GRACE_MS) {
      // Two tabs (or a retry) refreshed with the same cookie at once and the
      // other one won. The browser already holds the new cookie, so this
      // caller only needs an access token — not a second rotation, and not
      // to be signed out for losing a race.
      const live = await liveSession(rotated.sessionId);
      if (live) return NextResponse.json({ accessToken: await accessFor(live) });
    }
    if (rotated) {
      // An old token, replayed after its grace: someone else may hold a copy,
      // or a lost response left this device on the old cookie. End this one
      // session only. The copy is worthless and the person's other devices
      // stay signed in.
      await revokeSession(rotated.sessionId);
    }
    // A token whose session was revoked on purpose ("sign out that device",
    // "sign out everywhere else", a password reset) is just a signed-out
    // device waking up. It must not end anyone else's session.
    const rejected = NextResponse.json(
      { error: "Invalid or expired refresh token" },
      { status: 401 },
    );
    clearRefreshTokenCookie(rejected);
    return rejected;
  }

  // Rotate the refresh token — compare-and-swap, so of two requests holding
  // the same token exactly one rotates it.
  const newRefreshTokenRaw = generateRefreshToken();
  const newRefreshTokenHash = hashToken(newRefreshTokenRaw);
  const newExpiresAt = new Date(
    Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  const swapped = await prisma.session.updateMany({
    where: { id: session.id, refreshTokenHash: tokenHash, revokedAt: null },
    data: {
      refreshTokenHash: newRefreshTokenHash,
      expiresAt: newExpiresAt,
      ipHash: hashIp(
        getClientIp(req),
      ),
    },
  });
  if (swapped.count === 0) {
    // Lost the race to a concurrent refresh: same as the grace path above.
    return NextResponse.json({ accessToken: await accessFor(session) });
  }
  await prisma.$executeRawUnsafe(
    `INSERT INTO session_rotations (prev_hash, session_id) VALUES ($1, $2::uuid) ON CONFLICT (prev_hash) DO NOTHING`,
    tokenHash,
    session.id,
  );

  const accessToken = await accessFor(session);

  // Touch device lastActiveAt
  await prisma.device.update({
    where: { id: session.deviceId },
    data: { lastActiveAt: new Date() },
  });

  const res = NextResponse.json({ accessToken });
  setRefreshTokenCookie(res, newRefreshTokenRaw);
  return res;
}
