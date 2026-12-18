/// <reference types="jest" />

/**
 * Refresh-token rotation: exactly one of two racing refreshes rotates; the
 * loser (and a replay within a minute) gets an access token without a new
 * cookie; an old token replayed after that ends every session the person has.
 */

const mockPrisma = {
  session: { findFirst: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
  device: { update: jest.fn() },
  $queryRawUnsafe: jest.fn(),
  $executeRawUnsafe: jest.fn(),
};
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/ensureSyncColumns", () => ({ ensureSyncColumns: async () => {} }));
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

const post = () =>
  new NextRequest("http://localhost/api/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: "es_refresh=old" },
    body: JSON.stringify({ refreshToken: "old" }),
  });

const live = {
  id: "s1",
  userId: "u1",
  deviceId: "d1",
  user: { id: "u1", deletedAt: null },
  device: { id: "d1", workspaceId: "w1", revokedAt: null },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
});

test("a current token rotates once and the old hash is remembered", async () => {
  mockPrisma.session.findFirst.mockResolvedValueOnce(live);
  mockPrisma.session.updateMany.mockResolvedValueOnce({ count: 1 });
  const res = await POST(post());
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toContain("new-refresh");
  expect(mockPrisma.session.updateMany.mock.calls[0][0].where).toMatchObject({ id: "s1", refreshTokenHash: "hash-old" });
  expect(mockPrisma.$executeRawUnsafe.mock.calls[0][0]).toContain("INSERT INTO session_rotations");
});

test("the loser of a race gets an access token and no new cookie", async () => {
  mockPrisma.session.findFirst.mockResolvedValueOnce(live);
  mockPrisma.session.updateMany.mockResolvedValueOnce({ count: 0 });
  const res = await POST(post());
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ accessToken: "access" });
  expect(res.headers.get("set-cookie")).toBeNull();
});

test("a just-rotated token is honoured within the grace window", async () => {
  mockPrisma.session.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(live);
  mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ session_id: "s1", rotated_at: new Date(Date.now() - 5_000) }]);
  const res = await POST(post());
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toBeNull();
  expect(mockPrisma.session.updateMany).not.toHaveBeenCalled();
});

test("an old token replayed after the grace ends only that session", async () => {
  mockPrisma.session.findFirst.mockResolvedValueOnce(null);
  mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ session_id: "s1", rotated_at: new Date(Date.now() - 10 * 60_000) }]);
  mockPrisma.session.updateMany.mockResolvedValueOnce({ count: 1 });
  const res = await POST(post());
  expect(res.status).toBe(401);
  expect(mockPrisma.session.updateMany).toHaveBeenCalledTimes(1);
  expect(mockPrisma.session.updateMany).toHaveBeenCalledWith({ where: { id: "s1", revokedAt: null }, data: { revokedAt: expect.any(Date) } });
});

test("a signed-out device waking up with a revoked token does not sign anyone else out", async () => {
  // No live session, no rotation record: the token belongs to a session the
  // person ended on purpose from another device.
  mockPrisma.session.findFirst.mockResolvedValue(null);
  mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
  const res = await POST(post());
  expect(res.status).toBe(401);
  expect(mockPrisma.session.updateMany).not.toHaveBeenCalled();
  // The dead cookie is cleared so the device stops retrying it.
  expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
});
