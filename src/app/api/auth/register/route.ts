import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { startSession } from "@/lib/server/sessionIssue";
import { hashPassword } from "@/lib/server/password";
import { getClientIp } from "@/lib/server/guards";
import {
  signAccessToken,
  hashIp,
} from "@/lib/server/tokens";
import { audit } from "@/lib/server/audit";
import { registerSchema } from "@/lib/validators";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { rateLimit } from "@/lib/server/rateLimit";
import { verifyCaptcha } from "@/lib/server/captcha";
import { setRefreshTokenCookie } from "@/lib/server/cookies";


export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await rateLimit(`register:${hashIp(ip)}`, 5, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }

  // Parse & validate
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { email, password, name } = parsed.data;

  // CAPTCHA verification (enabled when TURNSTILE_SECRET_KEY is set)
  // Read from the raw body: the zod schema strips unknown keys, so parsed.data never has it.
  // No client widget sends a token yet (owner decision: Turnstile), so leave TURNSTILE_SECRET_KEY unset.
  const captchaToken =
    typeof (body as Record<string, unknown>)?.captchaToken === "string"
      ? (body as Record<string, string>).captchaToken
      : undefined;
  if (!(await verifyCaptcha(captchaToken, ip))) {
    return NextResponse.json({ error: "CAPTCHA verification failed" }, { status: 403 });
  }

  try {
  // Check for existing user
  const existing = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "If this email is not already registered, a new account has been created. Check your email to continue." },
      { status: 200 },
    );
  }

  // Create user + default workspace + membership + settings atomically
  const passwordHash = await hashPassword(password);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash,
        name: name ?? "",
      },
    });

    const workspace = await tx.workspace.create({
      data: {
        name: "My Expenses",
        ownerId: user.id,
      },
    });

    await tx.membership.create({
      data: {
        userId: user.id,
        workspaceId: workspace.id,
        role: "OWNER",
      },
    });

    await tx.workspaceSettings.create({
      data: {
        workspaceId: workspace.id,
        salary: 0,
        currency: "INR",
        categories: DEFAULT_CATEGORIES,
      },
    });

    // Create device & session
    const { device, session, refreshTokenRaw } = await startSession(tx, {
      userId: user.id,
      workspaceId: workspace.id,
      userAgent: req.headers.get("user-agent") ?? "",
      clientId: req.headers.get("x-device-id"),
      ipHash: hashIp(getClientIp(req)),
    });

    return { user, workspace, device, session, refreshTokenRaw };
  });

  const accessToken = await signAccessToken({
    userId: result.user.id,
    sessionId: result.session.id,
    deviceId: result.device.id,
    workspaceId: result.workspace.id,
  });

  await audit({
    userId: result.user.id,
    entityType: "user",
    entityId: result.user.id,
    action: "user.register",
    ipHash: hashIp(
      getClientIp(req),
    ),
  });

  const res = NextResponse.json(
    {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
      },
      workspace: {
        id: result.workspace.id,
        name: result.workspace.name,
      },
      accessToken,
    },
    { status: 201 },
  );
  setRefreshTokenCookie(res, result.refreshTokenRaw);
  return res;
  } catch (err) {
    // Log the detail server-side; never expose internals (schema state, secrets
    // configuration, exception class names) to an unauthenticated caller.
    console.error("[register]", err);
    const message = err instanceof Error ? err.message : String(err);

    if (message.includes("connect") || message.includes("ECONNREFUSED")) {
      return NextResponse.json(
        { error: "Service is temporarily unavailable. Please try again." },
        { status: 503 },
      );
    }
    if (message.includes("unique constraint") || message.includes("duplicate key")) {
      return NextResponse.json(
        { error: "If this email is not already registered, a new account has been created. Check your email to continue." },
        { status: 200 },
      );
    }
    return NextResponse.json(
      { error: "Registration failed. Please try again later." },
      { status: 500 },
    );
  }
}

