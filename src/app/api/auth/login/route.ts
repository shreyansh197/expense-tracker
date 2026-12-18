import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { startSession } from "@/lib/server/sessionIssue";
import { spendPasswordCheckTime, verifyPassword } from "@/lib/server/password";
import { getClientIp } from "@/lib/server/guards";
import {
  signAccessToken,
  sign2FAChallenge,
  hashToken,
  hashIp,
} from "@/lib/server/tokens";
import { audit } from "@/lib/server/audit";
import { loginSchema } from "@/lib/validators";
import { rateLimit } from "@/lib/server/rateLimit";
import { setRefreshTokenCookie } from "@/lib/server/cookies";


export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await rateLimit(`login:${hashIp(ip)}`, 10, 60_000);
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

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { email, password } = parsed.data;

  const accountLimit = await rateLimit(`login-account:${hashToken(email.toLowerCase())}`, 10, 15 * 60_000);
  if (!accountLimit.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(accountLimit.retryAfter) } },
    );
  }

  try {
  // Find user
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      passwordHash: true,
      totpEnabledAt: true,
      deletedAt: true,
    },
  });

  if (!user || user.deletedAt || !user.passwordHash) {
    // Same cost as a real check, so timing doesn't reveal whether the email exists.
    await spendPasswordCheckTime(password);
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 },
    );
  }

  const validPassword = await verifyPassword(password, user.passwordHash);
  if (!validPassword) {
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 },
    );
  }

  // If 2FA is enabled, return a pending state
  if (user.totpEnabledAt) {
    const challengeToken = await sign2FAChallenge(user.id);
    return NextResponse.json({
      requires2FA: true,
      challengeToken,
    });
  }

  // Get the user's primary workspace (first owned)
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { workspaceId: true, role: true },
  });

  if (!membership) {
    return NextResponse.json(
      { error: "No workspace found. Contact support." },
      { status: 500 },
    );
  }

  // Create device + session (reuses this browser's device if it signed in before)
  const result = await prisma.$transaction((tx) =>
    startSession(tx, {
      userId: user.id,
      workspaceId: membership.workspaceId,
      userAgent: req.headers.get("user-agent") ?? "",
      clientId: req.headers.get("x-device-id"),
      ipHash: hashIp(getClientIp(req)),
    }),
  );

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
    meta: { method: "password" },
    ipHash: hashIp(
      getClientIp(req),
    ),
  });

  // Fetch all workspaces for the user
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
  } catch (err) {
    // Detail stays in the server log; callers only see a generic message.
    console.error("[login]", err);
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("connect") || message.includes("ECONNREFUSED")) {
      return NextResponse.json(
        { error: "Service is temporarily unavailable. Please try again." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Login failed. Please try again later." },
      { status: 500 },
    );
  }
}

