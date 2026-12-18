/// <reference types="jest" />

/**
 * Signing out must end the session and clear the 30-day cookie even when the
 * short-lived access token is gone (offline for a while, expired, revoked).
 */

const mockPrisma = {
  session: { findFirst: jest.fn(), updateMany: jest.fn() },
};
const mockRequireAuth = jest.fn();
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/guards", () => ({
  requireAuth: (...a: unknown[]) => mockRequireAuth(...a),
  getClientIp: () => "127.0.0.1",
}));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => {}) }));
jest.mock("@/lib/server/tokens", () => ({
  hashToken: (t: string) => `hash-${t}`,
  hashIp: (ip: string) => `ip-${ip}`,
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/logout/route";

const post = (cookie?: string) =>
  new NextRequest("http://localhost/api/auth/logout", {
    method: "POST",
    headers: cookie ? { cookie } : {},
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.session.updateMany.mockResolvedValue({ count: 1 });
});

test("with no access token, the cookie's session is still ended and the cookie cleared", async () => {
  mockRequireAuth.mockResolvedValue(null);
  mockPrisma.session.findFirst.mockResolvedValue({ id: "s1", userId: "u1" });
  const res = await POST(post("refresh_token=tok"));
  expect(res.status).toBe(200);
  expect(mockPrisma.session.updateMany).toHaveBeenCalledWith({
    where: { id: { in: ["s1"] }, revokedAt: null },
    data: { revokedAt: expect.any(Date) },
  });
  expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
});

test("an unknown cookie is not an error and the cookie is still cleared", async () => {
  mockRequireAuth.mockResolvedValue(null);
  mockPrisma.session.findFirst.mockResolvedValue(null);
  const res = await POST(post("refresh_token=nobody"));
  expect(res.status).toBe(200);
  expect(mockPrisma.session.updateMany).not.toHaveBeenCalled();
  expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
});

test("with an access token, only that device's sessions end", async () => {
  mockRequireAuth.mockResolvedValue({ userId: "u1", sessionId: "s9" });
  mockPrisma.session.findFirst.mockResolvedValue(null);
  const res = await POST(post());
  expect(res.status).toBe(200);
  expect(mockPrisma.session.updateMany).toHaveBeenCalledWith({
    where: { id: { in: ["s9"] }, revokedAt: null },
    data: { revokedAt: expect.any(Date) },
  });
});
