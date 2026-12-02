/// <reference types="jest" />

/**
 * A device with no refresh cookie must be told its session is gone (401).
 * A 400 is classified as a transient error by the client, which kept expired
 * devices looking signed in while sync silently stopped.
 */

const mockPrisma = {
  session: { findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  device: { update: jest.fn() },
};
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/guards", () => ({ getClientIp: () => "127.0.0.1" }));
jest.mock("@/lib/server/tokens", () => ({
  hashToken: (t: string) => `hash-${t}`,
  hashIp: (ip: string) => `ip-${ip}`,
  generateRefreshToken: () => "new-refresh",
  signAccessToken: jest.fn(async () => "access"),
  REFRESH_TOKEN_TTL_DAYS: 30,
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/refresh/route";

const post = (body?: string) =>
  new NextRequest("http://localhost/api/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

beforeEach(() => jest.clearAllMocks());

describe("POST /api/auth/refresh without a session", () => {
  test.each([
    ["empty JSON object (what the client sends when the cookie is gone)", "{}"],
    ["no body at all", undefined],
    ["malformed JSON", "{oops"],
    ["empty token", '{"refreshToken":""}'],
    ["wrong type", '{"refreshToken":123}'],
  ])("%s → 401", async (_name, body) => {
    const res = await POST(post(body));
    expect(res.status).toBe(401);
    expect(mockPrisma.session.findFirst).not.toHaveBeenCalled();
  });

  test("an unknown token is also 401", async () => {
    mockPrisma.session.findFirst.mockResolvedValue(null);
    const res = await POST(post('{"refreshToken":"not-a-real-token"}'));
    expect(res.status).toBe(401);
  });
});
