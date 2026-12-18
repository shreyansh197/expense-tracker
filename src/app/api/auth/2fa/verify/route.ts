import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireAuth, jsonError , getClientIp} from "@/lib/server/guards";
import { verifyTotp, generateRecoveryCodes } from "@/lib/server/totp";
import { audit } from "@/lib/server/audit";
import { hashIp, hashToken } from "@/lib/server/tokens";
import { totpVerifySchema } from "@/lib/validators";
import { rateLimit } from "@/lib/server/rateLimit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await rateLimit(`2fa-enable:${hashIp(ip)}`, 5, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }

  const auth = await requireAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);

  // Per-user cap, so a stolen access token cannot grind the code from many IPs.
  const userRl = await rateLimit(`2fa-verify:${auth.userId}`, 5, 15 * 60_000);
  if (!userRl.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(userRl.retryAfter) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON", 400);
  }

  const parsed = totpVerifySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid code format", 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { totpSecret: true, totpEnabledAt: true },
  });

  if (!user?.totpSecret) {
    return jsonError("TOTP not set up. Call GET /api/auth/2fa first.", 400);
  }

  // Already enabled: this route is the enrolment step only. Refusing here stops
  // it being used as a TOTP-guessing oracle with a session token.
  if (user.totpEnabledAt) {
    return jsonError("Two-factor authentication is already enabled", 400);
  }

  const valid = verifyTotp(user.totpSecret, parsed.data.code);
  if (!valid) {
    return jsonError("Invalid TOTP code", 400);
  }

  {
    const codes = generateRecoveryCodes();
    const hashedCodes = codes.map((c) => hashToken(c));
    await prisma.user.update({
      where: { id: auth.userId },
      data: {
        totpEnabledAt: new Date(),
        recoveryCodes: hashedCodes,
      },
    });

    await audit({
      userId: auth.userId,
      entityType: "user",
      entityId: auth.userId,
      action: "user.2fa_enable",
      ipHash: hashIp(
        getClientIp(req),
      ),
    });

    return NextResponse.json({
      enabled: true,
      recoveryCodes: codes,
    });
  }
}
