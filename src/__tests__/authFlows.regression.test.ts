/// <reference types="jest" />
/**
 * Regression probes around the recent auth fixes (per-device sign-out,
 * offline sign-out, recovery codes, session helper dedupe): full route
 * handlers, real JWT, real bcrypt and TOTP, in-memory database.
 */
import { makeFakePrisma, TEST_JWT_SECRET } from "./helpers/fakeDb";

process.env.JWT_SECRET = TEST_JWT_SECRET;

const fake = makeFakePrisma();
const rotations = new Map<string, { session_id: string; rotated_at: Date }>();
const p = fake.prisma as unknown as Record<string, unknown>;
p.$queryRawUnsafe = async (sql: string, prev: string) => {
  if (sql.includes("session_rotations")) {
    const r = rotations.get(prev);
    return r ? [r] : [];
  }
  return [];
};
p.$executeRawUnsafe = async (sql: string, prev: string, sid: string) => {
  if (sql.includes("session_rotations") && !rotations.has(prev)) rotations.set(prev, { session_id: sid, rotated_at: new Date() });
  return 1;
};
// Recovery-code consumption is a tagged $executeRaw (array_remove under row lock).
p.$executeRaw = async (_s: TemplateStringsArray, codeHash: string, userId: string) => {
  const u = users.find((x) => x.id === userId);
  if (!u || !u.recoveryCodes.includes(codeHash)) return 0;
  u.recoveryCodes = u.recoveryCodes.filter((c) => c !== codeHash);
  return 1;
};
type U = { id: string; email: string; name: string; avatarUrl: null; passwordHash: string; totpSecret: string | null; totpEnabledAt: Date | null; deletedAt: null; recoveryCodes: string[] };
const users: U[] = [];
p.user = {
  findUnique: async ({ where }: { where: { id?: string; email?: string } }) =>
    users.find((u) => (where.id && u.id === where.id) || (where.email && u.email === where.email)) ?? null,
};
p.membership = {
  ...(p.membership as object),
  findFirst: async ({ where }: { where: { userId: string } }) => fake.tables.membership.find((m) => m.userId === where.userId) ?? null,
  findMany: async ({ where }: { where: { userId: string } }) =>
    fake.tables.membership.filter((m) => m.userId === where.userId).map((m) => ({ ...m, workspace: { id: m.workspaceId, name: "My Expenses" } })),
};

jest.mock("@/lib/server/prisma", () => ({ prisma: fake.prisma }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => {}) }));
jest.mock("@/lib/server/ensureSyncColumns", () => ({ ensureSyncColumns: jest.fn(async () => {}) }));

import { NextRequest } from "next/server";
import * as OTPAuth from "otpauth";
import { hashPassword } from "@/lib/server/password";
import { hashToken } from "@/lib/server/tokens";
import { generateRecoveryCodes } from "@/lib/server/totp";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as verify2fa } from "@/app/api/auth/login/verify-2fa/route";
import { POST as refresh } from "@/app/api/auth/refresh/route";
import { POST as logout } from "@/app/api/auth/logout/route";

const WS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const cookieOf = (res: Response) => /refresh_token=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";
const loginReq = (deviceId: string, ip: string) =>
  new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-device-id": deviceId, "x-real-ip": ip, "user-agent": "Mozilla/5.0 (iPhone)" },
    body: JSON.stringify({ email: "a@example.com", password: "correct horse battery" }),
  });
const refreshReq = (cookie: string) => new NextRequest("http://localhost/api/auth/refresh", { method: "POST", headers: { cookie: `refresh_token=${cookie}` } });

// Sessions in the fake need user/device embedded for the refresh route's include.
const origCreate = fake.prisma.session.create;
fake.prisma.session.create = async (args: { data: Record<string, unknown> }) => {
  const row = await origCreate(args);
  row.user = { id: row.userId, deletedAt: null };
  row.device = { id: row.deviceId, workspaceId: WS, revokedAt: null };
  return row;
};

let recovery: string[] = [];
let totp: OTPAuth.TOTP;

beforeAll(async () => {
  totp = new OTPAuth.TOTP({ secret: new OTPAuth.Secret({ size: 20 }) });
  recovery = generateRecoveryCodes();
  users.push({ id: "user-1", email: "a@example.com", name: "", avatarUrl: null, passwordHash: await hashPassword("correct horse battery"), totpSecret: null, totpEnabledAt: null, deletedAt: null, recoveryCodes: recovery.map(hashToken) });
  fake.tables.membership.push({ userId: "user-1", workspaceId: WS, role: "OWNER", createdAt: new Date() });
}, 30_000);

const liveSessions = () => fake.tables.session.filter((s) => !s.revokedAt);

describe("login → refresh rotation → sign-out", () => {
  test("two devices sign in; signing out one never signs out the other (AUTH-01/03 regression)", async () => {
    const a = await login(loginReq("device-phone", "1.1.1.1"));
    const b = await login(loginReq("device-ipad", "1.1.1.2"));
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const phone = cookieOf(a);
    const ipad = cookieOf(b);
    expect(liveSessions()).toHaveLength(2);

    // Rotate the iPad once; the new cookie works, the old one gets an access token in grace.
    const r1 = await refresh(refreshReq(ipad));
    const ipad2 = cookieOf(r1);
    expect(r1.status).toBe(200);
    expect(ipad2).not.toBe(ipad);
    const graced = await refresh(refreshReq(ipad));
    expect(graced.status).toBe(200);
    expect(cookieOf(graced)).toBe(""); // no second rotation

    // The iPad signs out with only its cookie (no access token).
    const out = await logout(new NextRequest("http://localhost/api/auth/logout", { method: "POST", headers: { cookie: `refresh_token=${ipad2}` } }));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");

    // The signed-out iPad wakes up and refreshes with its dead cookie: 401, cookie cleared,
    // and the phone is still signed in.
    const wake = await refresh(refreshReq(ipad2));
    expect(wake.status).toBe(401);
    expect(wake.headers.get("set-cookie")).toContain("Max-Age=0");
    const phoneStill = await refresh(refreshReq(phone));
    expect(phoneStill.status).toBe(200);
  }, 30_000);

  test("an old token replayed after the grace window ends only its own session", async () => {
    const a = await login(loginReq("device-laptop", "1.1.1.3"));
    const c0 = cookieOf(a);
    const r = await refresh(refreshReq(c0));
    expect(r.status).toBe(200);
    // Age the rotation past the 60 s grace.
    rotations.get(hashToken(c0))!.rotated_at = new Date(Date.now() - 120_000);
    const before = liveSessions().length;
    const replay = await refresh(refreshReq(c0));
    expect(replay.status).toBe(401);
    expect(liveSessions().length).toBe(before - 1);
  }, 30_000);

  test("re-login on the same device id replaces that device's session only", async () => {
    const before = liveSessions().length;
    const again = await login(loginReq("device-phone", "1.1.1.1"));
    expect(again.status).toBe(200);
    expect(liveSessions().length).toBe(before); // one ended, one started
  }, 30_000);
});

describe("2FA login with a real recovery code (AUTH-02 regression)", () => {
  beforeAll(() => {
    users[0].totpSecret = totp.secret.base32;
    users[0].totpEnabledAt = new Date();
  });

  async function challenge(ip: string) {
    const res = await login(loginReq("device-2fa", ip));
    const body = await res.json();
    expect(body.requires2FA).toBe(true);
    return body.challengeToken as string;
  }
  const verify = (challengeToken: string, code: string, ip: string) =>
    verify2fa(new NextRequest("http://localhost/api/auth/login/verify-2fa", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": ip, "x-device-id": "device-2fa" },
      body: JSON.stringify({ challengeToken, code }),
    }));

  test("a real recovery code, typed lower-case with a dash, signs in once and only once", async () => {
    const code = recovery[0];
    const typed = `${code.slice(0, 5).toLowerCase()}-${code.slice(5).toLowerCase()}`;
    const ok = await verify(await challenge("2.2.2.1"), typed, "2.2.2.1");
    expect(ok.status).toBe(200);
    const again = await verify(await challenge("2.2.2.2"), typed, "2.2.2.2");
    expect(again.status).toBe(401);
  }, 30_000);

  test("a TOTP code signs in; the same challenge cannot be used twice", async () => {
    const ch = await challenge("2.2.2.3");
    const first = await verify(ch, totp.generate(), "2.2.2.3");
    expect(first.status).toBe(200);
    const replay = await verify(ch, totp.generate(), "2.2.2.4");
    expect(replay.status).toBe(401);
  }, 30_000);
});
