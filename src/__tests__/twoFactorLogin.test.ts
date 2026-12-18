/// <reference types="jest" />

const mockPrisma = {
  user: { findUnique: jest.fn(), updateMany: jest.fn() },
  membership: { findFirst: jest.fn(), findMany: jest.fn() },
  device: { findFirst: jest.fn(), create: jest.fn() },
  session: { create: jest.fn() },
  verificationToken: { updateMany: jest.fn() },
  $executeRaw: jest.fn(),
  $transaction: jest.fn(),
};
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/guards", () => ({ getClientIp: () => "127.0.0.1" }));
jest.mock("@/lib/server/totp", () => ({ verifyTotp: () => false }));
jest.mock("@/lib/server/rateLimit", () => ({ rateLimit: async () => ({ ok: true }) }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn() }));
jest.mock("@/lib/server/tokens", () => ({
  hashToken: (t: string) => `hash-${t}`,
  hashIp: (ip: string) => ip,
  verify2FAChallenge: async () => "user-1",
  signAccessToken: jest.fn(async () => "access-token"),
  generateRefreshToken: () => "refresh-token",
  REFRESH_TOKEN_TTL_DAYS: 30,
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/login/verify-2fa/route";

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.user.findUnique.mockResolvedValue({
    id: "user-1", totpEnabledAt: new Date(), totpSecret: "secret",
    deletedAt: null, recoveryCodes: ["hash-A1B2C3D4E5", "hash-ijklmnop"],
  });
  mockPrisma.membership.findFirst.mockResolvedValue({ workspaceId: "workspace-1" });
  mockPrisma.membership.findMany.mockResolvedValue([]);
  mockPrisma.user.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.device.findFirst.mockResolvedValue(null);
  mockPrisma.device.create.mockResolvedValue({ id: "device-1" });
  mockPrisma.session.create.mockResolvedValue({ id: "session-1" });
  mockPrisma.$transaction.mockImplementation(async (fn) => fn(mockPrisma));
  mockPrisma.verificationToken.updateMany.mockResolvedValue({ count: 1 });
});

const request = () => new NextRequest("http://localhost/api/auth/login/verify-2fa", {
  method: "POST",
  body: JSON.stringify({ challengeToken: "challenge-token", code: "a1b2c-3d4e5" }),
});

test("a recovery code cannot authenticate after its atomic removal fails", async () => {
  mockPrisma.$executeRaw.mockResolvedValue(0);
  const response = await POST(request());
  expect(response.status).toBe(401);
  expect(mockPrisma.$executeRaw).toHaveBeenCalled();
});

test("a previously used challenge cannot create another session", async () => {
  mockPrisma.verificationToken.updateMany.mockResolvedValue({ count: 0 });
  const response = await POST(request());
  expect(response.status).toBe(401);
  expect(mockPrisma.$executeRaw).not.toHaveBeenCalled();
});

test("an unused challenge and successfully removed recovery code complete login", async () => {
  mockPrisma.$executeRaw.mockResolvedValue(1);
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ accessToken: "access-token" });
  expect(mockPrisma.verificationToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ tokenHash: "hash-challenge-token", type: "2fa_challenge", usedAt: null }),
  }));
  expect(mockPrisma.session.create).toHaveBeenCalledTimes(1);
});
