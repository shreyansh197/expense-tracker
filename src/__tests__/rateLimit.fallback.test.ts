/// <reference types="jest" />

// Force the DB backend to fail so the in-memory fallback is exercised.
jest.mock("@/lib/server/prisma", () => ({
  prisma: {
    $executeRawUnsafe: jest.fn(async () => { throw new Error("db down"); }),
    $queryRaw: jest.fn(async () => { throw new Error("db down"); }),
  },
}));

import { rateLimit } from "@/lib/server/rateLimit";

describe("in-memory rate limit fallback", () => {
  test("production fails closed when shared rate-limit storage is unavailable", async () => {
    const environment = process.env.NODE_ENV;
    Reflect.set(process.env, "NODE_ENV", "production");
    try {
      expect((await rateLimit(`production:${Math.random()}`, 5, 60_000)).ok).toBe(false);
    } finally {
      Reflect.set(process.env, "NODE_ENV", environment);
    }
  });

  test("blocks after the limit and reports a retry delay", async () => {
    const key = `test:${Math.random()}`;
    for (let i = 0; i < 3; i++) expect((await rateLimit(key, 3, 60_000)).ok).toBe(true);
    const blocked = await rateLimit(key, 3, 60_000);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  test("keys are independent", async () => {
    const a = `a:${Math.random()}`;
    const b = `b:${Math.random()}`;
    await rateLimit(a, 1, 60_000);
    expect((await rateLimit(a, 1, 60_000)).ok).toBe(false);
    expect((await rateLimit(b, 1, 60_000)).ok).toBe(true);
  });

  test("a flood of unique keys cannot evict a live blocked window", async () => {
    const first = `flood-first:${Math.random()}`;
    expect((await rateLimit(first, 1, 60_000)).ok).toBe(true);
    expect((await rateLimit(first, 1, 60_000)).ok).toBe(false); // tracked and blocked

    // Far more unique keys than the store may hold (10,000).
    for (let i = 0; i < 12_000; i++) await rateLimit(`flood:${i}`, 5, 60_000);

    expect((await rateLimit(first, 1, 60_000)).ok).toBe(false);
    const newKey = await rateLimit("flood:recent", 1, 60_000);
    expect(newKey.ok).toBe(false);
    if (!newKey.ok) expect(newKey.retryAfter).toBeGreaterThan(0);
  }, 60_000);
});
