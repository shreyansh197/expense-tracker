import { NextRequest, NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { passkeyLoginOptionsSchema } from "@/lib/validators";
import { getWebAuthnConfig } from "@/lib/server/webauthn";

/**
 * POST /api/auth/passkey/login-options
 *
 * Always the usernameless (discoverable-credential) flow: the response never
 * depends on who is asking. It used to look up an optional `email` and return
 * that account's credential ids — which told anyone, without signing in,
 * whether an email had an account and passkeys (account enumeration), on a
 * public, un-rate-limited route. `email` is still accepted, so older clients
 * don't break, and ignored. With no lookup there is no database access here at
 * all. Registration requires discoverable passkeys (register-options) so every
 * passkey can sign in this way.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = passkeyLoginOptionsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { rpID } = getWebAuthnConfig(req);

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "preferred",
  });

  const response = NextResponse.json(options);
  response.cookies.set("webauthn_challenge", options.challenge, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 300,
    path: "/",
  });

  return response;
}
