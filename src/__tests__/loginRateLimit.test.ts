/// <reference types="jest" />

const mockPrisma = { user: { findUnique: jest.fn(async () => null) } };
const mockRateLimit = jest.fn(async (key: string) => key.startsWith("login-account:")
  ? { ok: false, retryAfter: 60 }
  : { ok: true });
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/rateLimit", () => ({ rateLimit: mockRateLimit }));
jest.mock("@/lib/server/guards", () => ({ getClientIp: () => "127.0.0.1" }));
jest.mock("@/lib/server/password", () => ({ spendPasswordCheckTime: jest.fn() }));
jest.mock("@/lib/server/tokens", () => ({
  hashToken: (text: string) => `hashed-${text}`,
  hashIp: (text: string) => text,
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/login/route";

test("password login enforces a shared account limit before looking up the user", async () => {
  const response = await POST(new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "User@Example.test", password: "wrong-password" }),
  }));
  expect(response.status).toBe(429);
  expect(mockRateLimit).toHaveBeenCalledWith("login-account:hashed-user@example.test", 10, 15 * 60_000);
  expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
});
