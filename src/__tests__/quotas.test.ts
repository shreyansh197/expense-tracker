/// <reference types="jest" />
/**
 * Abuse of missing per-user quotas, and the rate limiter's own behaviour
 * (in-memory path; the Postgres path uses the same fixed-window arithmetic).
 */
import { makeFakePrisma, TEST_JWT_SECRET } from "./helpers/fakeDb";

process.env.JWT_SECRET = TEST_JWT_SECRET;
const fake = makeFakePrisma();
const auditRows: unknown[] = [];
jest.mock("@/lib/server/prisma", () => ({ prisma: fake.prisma }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async (r: unknown) => { auditRows.push(r); }) }));

import { NextRequest } from "next/server";
import { signAccessToken } from "@/lib/server/tokens";
import { rateLimit } from "@/lib/server/rateLimit";
import { POST as subscribe } from "@/app/api/push/subscribe/route";
import { POST as deadLetter } from "@/app/api/audit/sync-dead-letter/route";

const WS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let token = "";
beforeAll(async () => {
  token = await signAccessToken({ userId: "user-a", sessionId: "sess-a", deviceId: "dev-a", workspaceId: WS });
  fake.tables.session.push({ id: "sess-a", userId: "user-a", revokedAt: null });
  fake.tables.membership.push({ userId: "user-a", workspaceId: WS, role: "OWNER" });
});
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

describe("per-user quotas", () => {
  test("SAFE: one account cannot register an unbounded number of push subscriptions", async () => {
    let accepted = 0;
    for (let i = 0; i < 1000; i++) {
      const res = await subscribe(new NextRequest("http://localhost/api/push/subscribe", {
        method: "POST", headers: { ...headers, authorization: `Bearer ${token}` },
        body: JSON.stringify({ workspaceId: WS, subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/fake-${i}`, keys: { p256dh: "k", auth: "a" } } }),
      }));
      if (res.status === 200) accepted++;
    }
    // Every one of these becomes a push_deliveries row per notification and a
    // 10 s-timeout send in the shared cron (PUSH_DISPATCH_LIMIT = 500 per tick).
    expect({ accepted, stored: fake.tables.pushSubscription.length }).toEqual({ accepted: expect.any(Number), stored: expect.any(Number) });
    expect(accepted).toBeLessThanOrEqual(20);
  });

  test("SAFE: one account cannot write unbounded rows into the security log", async () => {
    auditRows.length = 0;
    for (let i = 0; i < 1000; i++) {
      await deadLetter(new NextRequest("http://localhost/api/audit/sync-dead-letter", {
        method: "POST", headers: { ...headers, authorization: `Bearer ${token}` },
        body: JSON.stringify({ workspaceId: WS, action: "discard", mutationSummary: { table: "expenses", operation: "upsert", idempotencyKey: `k${i}`, attempts: 1, lastError: "x".repeat(200) } }),
      }));
    }
    expect(auditRows.length).toBeLessThanOrEqual(100);
  });
});

describe("rate limiter (in-memory fallback, NODE_ENV=test)", () => {
  afterEach(() => jest.useRealTimers());

  test("MEASURE: a fixed window lets 2x the limit through across a window boundary", async () => {
    jest.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    const key = `burst-${Math.random()}`;
    jest.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    await rateLimit(key, 10, 60_000); // opens the window at t=0
    jest.setSystemTime(new Date("2026-01-01T00:00:59.900Z"));
    for (let i = 0; i < 9; i++) await rateLimit(key, 10, 60_000);
    jest.setSystemTime(new Date("2026-01-01T00:01:00.100Z"));
    let inBurst = 9;
    for (let i = 0; i < 10; i++) if ((await rateLimit(key, 10, 60_000)).ok) inBurst++;
    // 19 accepted inside 200 ms for a 10/min limit.
    expect(inBurst).toBe(19);
  });

  test("SAFE: the limit holds inside one window", async () => {
    const key = `hold-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 15; i++) results.push((await rateLimit(key, 10, 60_000)).ok);
    expect(results.filter(Boolean)).toHaveLength(10);
  });

  test("MEASURE: throughput of the limiter path itself", async () => {
    const t0 = performance.now();
    for (let i = 0; i < 20_000; i++) await rateLimit(`tp-${i % 500}`, 1_000_000, 60_000);
    const perCallUs = ((performance.now() - t0) / 20_000) * 1000;
    console.log(`[measure] rateLimit in-memory: ${perCallUs.toFixed(1)} µs/call (DB path not measurable here)`);
    expect(perCallUs).toBeLessThan(1000);
  });

  test("MEASURE: production fails closed when the database is unreachable (REL-02 still open)", async () => {
    const env = process.env as Record<string, string>;
    const prev = env.NODE_ENV;
    env.NODE_ENV = "production";
    const r = await rateLimit(`prod-${Math.random()}`, 10, 60_000);
    env.NODE_ENV = prev;
    expect(r).toEqual({ ok: false, retryAfter: 60 });
  });
});
