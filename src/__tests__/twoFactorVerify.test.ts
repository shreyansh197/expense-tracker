/// <reference types="jest" />
/** WP8: /api/auth/2fa/verify is the enrolment step only, not a TOTP oracle. */
import { makeFakePrisma, TEST_JWT_SECRET } from "./helpers/fakeDb";

process.env.JWT_SECRET = TEST_JWT_SECRET;
const fake = makeFakePrisma();
const userRow: Record<string, unknown> = { id: "user-a", totpSecret: "SECRET", totpEnabledAt: new Date() };
const prismaMock = {
  ...fake.prisma,
  user: {
    findUnique: jest.fn(async () => userRow),
    update: jest.fn(async () => userRow),
  },
};
jest.mock("@/lib/server/prisma", () => ({ prisma: prismaMock }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => undefined) }));
jest.mock("@/lib/server/totp", () => ({
  verifyTotp: jest.fn(() => true),
  generateRecoveryCodes: jest.fn(() => ["a", "b"]),
}));

import { NextRequest } from "next/server";
import { signAccessToken } from "@/lib/server/tokens";
import { verifyTotp } from "@/lib/server/totp";
import { POST } from "@/app/api/auth/2fa/verify/route";

const WS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let token = "";
beforeAll(async () => {
  token = await signAccessToken({ userId: "user-a", sessionId: "sess-a", deviceId: "dev-a", workspaceId: WS });
  fake.tables.session.push({ id: "sess-a", userId: "user-a", revokedAt: null });
});

const call = () =>
  POST(new NextRequest("http://localhost/api/auth/2fa/verify", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
    body: JSON.stringify({ code: "123456" }),
  }));

describe("2FA verify", () => {
  test("an already-enabled user gets 400 and the code is never checked", async () => {
    const res = await call();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/already enabled/i);
    expect(verifyTotp).not.toHaveBeenCalled();
  });

  test("enrolment still works while not yet enabled", async () => {
    userRow.totpEnabledAt = null;
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.enabled).toBe(true);
    expect(verifyTotp).toHaveBeenCalled();
  });
});
