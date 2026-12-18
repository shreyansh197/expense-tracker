/// <reference types="jest" />

/** Deleting an account must also clear what no cascade reaches. */

const tx = {
  workspace: { findMany: jest.fn() },
  pushSubscription: { findMany: jest.fn(), deleteMany: jest.fn() },
  pushDelivery: { deleteMany: jest.fn() },
  auditLog: { updateMany: jest.fn() },
  user: { delete: jest.fn() },
  $executeRaw: jest.fn(),
};
const mockPrisma = { $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/guards", () => ({
  requireAuth: async () => ({ userId: "u1", sessionId: "s1" }),
  jsonError: (m: string, status: number) => new Response(JSON.stringify({ error: m }), { status }),
  getClientIp: () => "127.0.0.1",
}));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => {}) }));
jest.mock("@/lib/server/tokens", () => ({ hashIp: (i: string) => `ip-${i}` }));

import { NextRequest } from "next/server";
import { DELETE } from "@/app/api/auth/delete-account/route";

beforeEach(() => {
  jest.clearAllMocks();
  tx.workspace.findMany.mockResolvedValue([{ id: "w1" }]);
  tx.pushSubscription.findMany.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
});

test("push subscriptions, their messages, the log's user id and rate limits go with the user", async () => {
  const res = await DELETE(new NextRequest("http://localhost/api/auth/delete-account", { method: "DELETE" }));
  expect(res.status).toBe(200);
  expect(tx.pushSubscription.findMany).toHaveBeenCalledWith({
    where: { OR: [{ userId: "u1" }, { workspaceId: { in: ["w1"] } }] },
    select: { id: true },
  });
  expect(tx.pushDelivery.deleteMany).toHaveBeenCalledWith({ where: { subscriptionId: { in: ["p1", "p2"] } } });
  expect(tx.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["p1", "p2"] } } });
  expect(tx.auditLog.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { OR: [{ userId: "u1" }, { entityId: "u1" }] },
    data: expect.objectContaining({ entityId: "deleted" }),
  }));
  expect(tx.$executeRaw).toHaveBeenCalled();
  expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: "u1" } });
});

test("the user row is deleted last, after the residue is cleared", async () => {
  await DELETE(new NextRequest("http://localhost/api/auth/delete-account", { method: "DELETE" }));
  const cleared = tx.pushSubscription.deleteMany.mock.invocationCallOrder[0];
  const deleted = tx.user.delete.mock.invocationCallOrder[0];
  expect(cleared).toBeLessThan(deleted);
});

test("the sign-in cookie is cleared in the same response", async () => {
  const res = await DELETE(new NextRequest("http://localhost/api/auth/delete-account", { method: "DELETE" }));
  const cookie = res.headers.get("set-cookie") ?? "";
  expect(cookie).toContain("Max-Age=0");
  expect(cookie).toMatch(/HttpOnly/i);
});
