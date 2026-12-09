/// <reference types="jest" />

const mockExecuteRaw = jest.fn();
const mockPrisma = { $executeRaw: mockExecuteRaw };
const mockRateLimit = jest.fn(async () => ({ ok: true }));
const mockCron = jest.fn(() => true);
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/rateLimit", () => ({ rateLimit: mockRateLimit }));
jest.mock("@/lib/server/guards", () => ({ getClientIp: () => "127.0.0.1" }));
jest.mock("@/lib/server/secrets", () => ({ hasValidCronSecret: mockCron }));

import * as fs from "fs";
import * as path from "path";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/admin/maintenance/route";

const call = () => POST(new NextRequest("http://localhost/api/admin/maintenance", { method: "POST" }));
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  mockExecuteRaw.mockReset();
  mockRateLimit.mockClear();
  mockCron.mockReturnValue(true);
});

describe("POST /api/admin/maintenance — idempotency key purge", () => {
  test("rejects callers without the cron secret, before touching the database", async () => {
    mockCron.mockReturnValue(false);
    const res = await call();
    expect(res.status).toBe(401);
    expect(mockRateLimit).not.toHaveBeenCalled();
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });

  test("is rate-limited", async () => {
    mockRateLimit.mockResolvedValueOnce({ ok: false, retryAfter: 30 } as never);
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });

  test("purges keys older than 90 days, in batches, until a short batch", async () => {
    mockExecuteRaw.mockResolvedValueOnce(5000).mockResolvedValueOnce(5000).mockResolvedValueOnce(123);
    const before = Date.now();
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.idempotencyKeys).toMatchObject({ deleted: 10123, batches: 3, retentionDays: 90, more: false });
    // Tagged template: the cutoff is a bound parameter, never string-built SQL.
    const [strings, cutoff, limit] = mockExecuteRaw.mock.calls[0];
    expect(strings.join("?")).toMatch(/DELETE FROM processed_idempotency_keys[\s\S]*processed_at < \?[\s\S]*LIMIT \?/);
    expect(limit).toBe(5000);
    expect(before - (cutoff as Date).getTime()).toBeGreaterThanOrEqual(90 * DAY - 1000);
    expect(before - (cutoff as Date).getTime()).toBeLessThanOrEqual(90 * DAY + 1000);
  });

  test("stops at the batch cap and reports a backlog for the next run", async () => {
    mockExecuteRaw.mockResolvedValue(5000);
    const body = await (await call()).json();
    expect(body.idempotencyKeys).toMatchObject({ deleted: 200000, batches: 40, more: true });
  });

  test("a database error returns 500 with what was done so far", async () => {
    mockExecuteRaw.mockResolvedValueOnce(5000).mockRejectedValueOnce(new Error("boom"));
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ deleted: 5000, batches: 1 });
  });

  test("the route bypasses the JWT gate like the other cron routes", () => {
    const proxy = fs.readFileSync(path.resolve(__dirname, "../proxy.ts"), "utf-8");
    expect(proxy).toContain('"/api/admin/maintenance"');
  });
});
