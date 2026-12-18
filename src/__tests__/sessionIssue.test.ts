/// <reference types="jest" />

jest.mock("@/lib/server/tokens", () => ({
  generateRefreshToken: () => "raw-token",
  hashToken: (t: string) => `hash-${t}`,
  REFRESH_TOKEN_TTL_DAYS: 30,
}));

import { startSession, parseDeviceName } from "@/lib/server/sessionIssue";

const makeTx = (existing: object | null) => ({
  device: {
    findFirst: jest.fn().mockResolvedValue(existing),
    update: jest.fn(),
    create: jest.fn().mockResolvedValue({ id: "d-new" }),
  },
  session: {
    updateMany: jest.fn(),
    create: jest.fn().mockResolvedValue({ id: "s-new" }),
  },
});
const base = { userId: "u1", workspaceId: "w1", userAgent: "Mozilla iPhone", ipHash: "iph" };

test("a new browser gets a device named from its user-agent and a session", async () => {
  const tx = makeTx(null);
  const out = await startSession(tx as never, { ...base, clientId: "c1" });
  expect(tx.device.findFirst).toHaveBeenCalledWith({ where: { userId: "u1", workspaceId: "w1", clientId: "c1", revokedAt: null } });
  expect(tx.device.create).toHaveBeenCalledWith({ data: expect.objectContaining({ clientId: "c1", name: "iPhone", platform: "web" }) });
  expect(tx.session.create).toHaveBeenCalledWith({ data: expect.objectContaining({ deviceId: "d-new", refreshTokenHash: "hash-raw-token", ipHash: "iph" }) });
  expect(out.refreshTokenRaw).toBe("raw-token");
});

test("a returning browser keeps its device and its older sessions end", async () => {
  const tx = makeTx({ id: "d1" });
  await startSession(tx as never, { ...base, clientId: "c1" });
  expect(tx.device.create).not.toHaveBeenCalled();
  expect(tx.session.updateMany).toHaveBeenCalledWith({ where: { deviceId: "d1", revokedAt: null }, data: { revokedAt: expect.any(Date) } });
});

test("with no device id it falls back to the user-agent", async () => {
  const tx = makeTx(null);
  await startSession(tx as never, { ...base, clientId: null });
  expect(tx.device.findFirst).toHaveBeenCalledWith({ where: { userId: "u1", workspaceId: "w1", userAgent: "Mozilla iPhone", revokedAt: null } });
});

test("device names", () => {
  expect(parseDeviceName("")).toBe("Unknown Device");
  expect(parseDeviceName("X11 Linux")).toBe("Linux PC");
});
