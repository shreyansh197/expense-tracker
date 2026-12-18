/// <reference types="jest" />
/**
 * Abuse cases against the auth layer. Each test states the SAFE outcome; a
 * failing test is a vulnerability or a regression.
 */
import { makeFakePrisma, TEST_JWT_SECRET } from "./helpers/fakeDb";

process.env.JWT_SECRET = TEST_JWT_SECRET;

const fake = makeFakePrisma();
jest.mock("@/lib/server/prisma", () => ({ prisma: fake.prisma }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => {}) }));
jest.mock("@/lib/server/ensureSyncColumns", () => ({ ensureSyncColumns: jest.fn(async () => {}) }));

import { NextRequest } from "next/server";
import { SignJWT, UnsecuredJWT } from "jose";
import { proxy } from "@/proxy";
import { signAccessToken, verifyAccessToken, sign2FAChallenge } from "@/lib/server/tokens";
import { requireAuth } from "@/lib/server/guards";
import { verify2FASchema, profileUpdateSchema } from "@/lib/validators";
import { generateRecoveryCodes } from "@/lib/server/totp";
import { POST as exchange } from "@/app/api/auth/google/exchange/route";

const secret = new TextEncoder().encode(TEST_JWT_SECRET);

beforeEach(() => {
  fake.tables.session.length = 0;
});

describe("AUTH: proxy in front of cookie-only endpoints", () => {
  test("SAFE: a sign-out with only the refresh cookie (no Bearer) reaches the logout route", () => {
    // pendingSignOut.endServerSession() posts with credentials only, no Authorization.
    const req = new NextRequest("http://localhost/api/auth/logout", {
      method: "POST",
      headers: { cookie: "refresh_token=abc" },
    });
    const res = proxy(req);
    // NextResponse.next() has status 200 and the x-middleware-next header.
    expect(res.status).not.toBe(401);
  });

  test("SAFE: the refresh endpoint (cookie-only) is reachable without a Bearer", () => {
    const res = proxy(new NextRequest("http://localhost/api/auth/refresh", { method: "POST" }));
    expect(res.status).toBe(200);
  });

  test("SAFE: a protected route without Bearer is refused at the proxy", () => {
    const res = proxy(new NextRequest("http://localhost/api/sync/commit", { method: "POST" }));
    expect(res.status).toBe(401);
  });

  test("SAFE: path tricks do not turn a protected route into a public one", () => {
    for (const p of ["/api/auth/login/../../sync/commit", "/api/auth/login%2F..%2F..%2Fsync%2Fcommit", "/api/auth/register/"]) {
      const res = proxy(new NextRequest(`http://localhost${p}`, { method: "POST" }));
      // Either refused, or (for the trailing slash) it is the public route itself.
      if (p.endsWith("/")) continue;
      expect(res.status).toBe(401);
    }
  });
});

describe("AUTH: access-token forgery", () => {
  const claims = { userId: "u1", sessionId: "s1", deviceId: "d1", workspaceId: "w1" };

  test("SAFE: a well-formed token verifies", async () => {
    const t = await signAccessToken(claims);
    await expect(verifyAccessToken(t)).resolves.toMatchObject({ sub: "u1", wid: "w1" });
  });

  test("SAFE: alg=none is refused", async () => {
    const t = new UnsecuredJWT({ sub: "u1", sid: "s1", did: "d1", wid: "w1" }).setIssuer("expenstream").setExpirationTime("5m").encode();
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  test("SAFE: HS512 with the same secret is refused (algorithm pinned)", async () => {
    const t = await new SignJWT({ sub: "u1", sid: "s1", did: "d1", wid: "w1" })
      .setProtectedHeader({ alg: "HS512" }).setIssuer("expenstream").setExpirationTime("5m").sign(secret);
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  test("SAFE: a 2FA challenge token cannot be used as an access token", async () => {
    (fake.prisma as unknown as { verificationToken: unknown }).verificationToken = { create: async () => ({}) };
    const t = await sign2FAChallenge("u1");
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  test("SAFE: an expired token is refused", async () => {
    const t = await new SignJWT({ sub: "u1", sid: "s1", did: "d1", wid: "w1" })
      .setProtectedHeader({ alg: "HS256" }).setIssuer("expenstream").setIssuedAt(1).setExpirationTime(2).sign(secret);
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  test("SAFE: a token for a revoked session is refused by requireAuth", async () => {
    fake.tables.session.push({ id: "s1", revokedAt: new Date() });
    const t = await signAccessToken(claims);
    const req = new NextRequest("http://localhost/api/x", { headers: { authorization: `Bearer ${t}` } });
    expect(await requireAuth(req)).toBeNull();
  });

  test("SAFE: the Google temp token cannot be an access token and vice versa", async () => {
    const temp = await new SignJWT({ data: {} }).setProtectedHeader({ alg: "HS256" }).setAudience("oauth-temp").setExpirationTime("5m").sign(secret);
    await expect(verifyAccessToken(temp)).rejects.toThrow();
    const access = await signAccessToken(claims);
    const res = await exchange(new NextRequest("http://localhost/api/auth/google/exchange", { method: "POST", headers: { cookie: `_oauth_tmp=${access}` } }));
    expect(res.status).toBe(401);
  });

  test("SAFE: an unsigned (alg=none) Google temp token is refused", async () => {
    const forged = new UnsecuredJWT({ data: { accessToken: "x", user: { id: "victim" } } }).setAudience("oauth-temp").setExpirationTime("5m").encode();
    const res = await exchange(new NextRequest("http://localhost/api/auth/google/exchange", { method: "POST", headers: { cookie: `_oauth_tmp=${forged}` } }));
    expect(res.status).toBe(401);
  });
});

describe("AUTH: recovery codes and avatar (fixes from the backend audit)", () => {
  test("SAFE: every real recovery code passes the login schema, typed in any case or with a dash", () => {
    for (const c of generateRecoveryCodes()) {
      expect(verify2FASchema.safeParse({ challengeToken: "x", code: c }).success).toBe(true);
      const typed = `${c.slice(0, 5).toLowerCase()}-${c.slice(5).toLowerCase()}`;
      expect(verify2FASchema.safeParse({ challengeToken: "x", code: typed }).success).toBe(true);
    }
  });

  test("SAFE: a 20 KB JPEG data URL is accepted; javascript:, svg and http are not", () => {
    const jpeg = `data:image/jpeg;base64,${"A".repeat(20_000)}`;
    expect(profileUpdateSchema.safeParse({ avatarUrl: jpeg }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ avatarUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ avatarUrl: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ avatarUrl: "http://example.com/a.png" }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ avatarUrl: `data:image/jpeg;base64,${"A".repeat(200_001)}` }).success).toBe(false);
  });

  test("SAFE: the avatar regex is linear on a hostile 200 KB input (no ReDoS)", () => {
    const hostile = `data:image/jpeg;base64,${"A".repeat(199_000)}!`;
    const t0 = performance.now();
    profileUpdateSchema.safeParse({ avatarUrl: hostile });
    expect(performance.now() - t0).toBeLessThan(200);
  });
});
