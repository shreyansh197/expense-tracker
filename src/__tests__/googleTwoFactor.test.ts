/// <reference types="jest" />

const mockTx = {
  user: { findUnique: jest.fn(), update: jest.fn() },
  membership: { findFirst: jest.fn(), findMany: jest.fn() },
  device: { findFirst: jest.fn(), create: jest.fn() },
  session: { create: jest.fn() },
};
jest.mock("@/lib/server/prisma", () => ({
  prisma: { $transaction: async (fn: (tx: typeof mockTx) => unknown) => fn(mockTx) },
}));
jest.mock("@/lib/server/guards", () => ({ getClientIp: () => "127.0.0.1" }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn() }));
jest.mock("jose", () => ({
  SignJWT: class {
    setProtectedHeader() { return this; }
    setAudience() { return this; }
    setExpirationTime() { return this; }
    async sign() { return "temporary-oauth-token"; }
  },
}));
jest.mock("@/lib/server/tokens", () => ({
  sign2FAChallenge: jest.fn(async () => "two-factor-challenge"),
  signAccessToken: jest.fn(async () => "access"),
  generateRefreshToken: () => "refresh",
  hashToken: (t: string) => t,
  hashIp: (t: string) => t,
  REFRESH_TOKEN_TTL_DAYS: 30,
}));

import { NextRequest } from "next/server";
import { GET } from "@/app/api/auth/google/callback/route";

test("Google login for a 2FA-enabled account issues no session before the second factor", async () => {
  const fetchMock = jest.spyOn(global, "fetch")
    .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "google-token" })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ id: "google-id", email: "test@example.test", verified_email: true })));
  process.env.GOOGLE_CLIENT_ID = "client";
  process.env.GOOGLE_CLIENT_SECRET = "secret";
  process.env.JWT_SECRET = "test-secret-with-at-least-thirty-two-characters";
  mockTx.user.findUnique.mockResolvedValue({
    id: "user-1", email: "test@example.test", deletedAt: null, totpEnabledAt: new Date(),
  });
  mockTx.membership.findFirst.mockResolvedValue({ workspaceId: "workspace-1" });
  mockTx.membership.findMany.mockResolvedValue([]);
  mockTx.device.findFirst.mockResolvedValue(null);
  mockTx.device.create.mockResolvedValue({ id: "device-1" });
  mockTx.session.create.mockResolvedValue({ id: "session-1" });
  try {
    const response = await GET(new NextRequest("http://localhost/api/auth/google/callback?code=code&state=state", {
      headers: { cookie: "_oauth_state=state" },
    }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/complete");
    expect(mockTx.session.create).not.toHaveBeenCalled();
    expect(response.cookies.get("_oauth_tmp")).toBeDefined();
  } finally {
    fetchMock.mockRestore();
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.JWT_SECRET;
  }
});
