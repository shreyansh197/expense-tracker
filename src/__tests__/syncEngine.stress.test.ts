/// <reference types="jest" />

/**
 * Sync engine stress tests — large queues, concurrency, a flaky server and
 * large paginated pulls, all against fake-indexeddb with a simulated server.
 */

const mockAuthFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();
const WS = "ws-stress-001";

jest.mock("@/lib/authClient", () => ({
  authFetch: (...args: [string, RequestInit?]) => mockAuthFetch(...args),
  getActiveWorkspaceId: () => WS,
  isAuthenticated: () => true,
  subscribeAuth: () => () => {},
}));
jest.mock("@/lib/supabase", () => ({
  supabase: { channel: () => ({ on: () => ({ subscribe: () => {} }), unsubscribe: () => {} }), removeChannel: () => {} },
}));
jest.mock("@/lib/crypto", () => ({
  encryptJSON: jest.fn(async (o: unknown) => JSON.stringify(o)),
  decryptJSON: jest.fn(async (s: string) => JSON.parse(s)),
  hasEncryptionKey: () => false,
}));
jest.mock("@sentry/nextjs", () => ({ captureException: jest.fn(), setUser: jest.fn() }));

import "fake-indexeddb/auto";
import { db } from "@/lib/db";
import { enqueueMutation, pushMutations, pullChanges, makeIdempotencyKey } from "@/lib/syncEngine";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const newMutation = (i: number) => ({
  table: "expenses" as const,
  operation: "upsert" as const,
  id: crypto.randomUUID(),
  data: { category: "groceries", amount: i + 1, day: 1, month: 1, year: 2025, isRecurring: false },
  idempotencyKey: makeIdempotencyKey(),
});

beforeEach(async () => {
  mockAuthFetch.mockReset();
  await db.mutations.clear();
  await db.expenses.clear();
  await db.syncMeta.clear();
});

describe("offline queue", () => {
  test("a large bulk import is never silently truncated", async () => {
    for (let i = 0; i < 700; i++) await enqueueMutation(newMutation(i), WS);
    expect(await db.mutations.where("workspaceId").equals(WS).count()).toBe(700);
  }, 60_000);

  test("concurrent enqueues all persist with unique keys", async () => {
    await Promise.all(Array.from({ length: 300 }, (_, i) => enqueueMutation(newMutation(i), WS)));
    const rows = await db.mutations.toArray();
    expect(rows).toHaveLength(300);
    expect(new Set(rows.map((r) => r.idempotencyKey)).size).toBe(300);
    expect(new Set(rows.map((r) => r.localId)).size).toBe(300);
  }, 60_000);
});

describe("flaky server", () => {
  test("every mutation is eventually applied exactly once despite failures, rejections and dropped acks", async () => {
    const total = 350;
    const mutations = Array.from({ length: total }, (_, i) => newMutation(i));
    for (const m of mutations) await enqueueMutation(m, WS);

    const applied = new Map<string, number>(); // idempotencyKey -> times applied
    let call = 0;
    mockAuthFetch.mockImplementation(async (_url, init) => {
      call++;
      const body = JSON.parse(String(init?.body)) as { mutations: { idempotencyKey: string }[] };
      const mode = call % 5;
      if (mode === 0) return json({ error: "boom" }, 500);
      if (mode === 1) throw new TypeError("network down");
      const results: { idempotencyKey: string; status: string }[] = [];
      body.mutations.forEach((m, i) => {
        // Server-side idempotency: a replayed key is not applied again.
        if (applied.has(m.idempotencyKey)) {
          results.push({ idempotencyKey: m.idempotencyKey, status: "applied" });
          return;
        }
        if (mode === 2 && i % 3 === 0) {
          results.push({ idempotencyKey: m.idempotencyKey, status: "error" });
        } else if (mode === 3 && i % 4 === 0) {
          applied.set(m.idempotencyKey, 1); // applied, but the ack is lost
        } else {
          applied.set(m.idempotencyKey, 1);
          results.push({ idempotencyKey: m.idempotencyKey, status: "applied" });
        }
      });
      return json({ results });
    });

    for (let round = 0; round < 300; round++) {
      await pushMutations(WS);
      if ((await db.mutations.count()) === 0) break;
      // Skip the backoff wait and the dead-letter threshold between rounds.
      await db.mutations.toCollection().modify({ nextRetryAt: 0, attempts: 0 });
    }

    expect(await db.mutations.count()).toBe(0);
    expect(applied.size).toBe(total);
    for (const m of mutations) expect(applied.get(m.idempotencyKey)).toBe(1);
  }, 120_000);
});

describe("large pulls", () => {
  test("3,500 expenses and tombstones across pages end in the correct local state", async () => {
    const now = Date.now();
    const row = (i: number, deleted: boolean) => ({
      id: crypto.randomUUID(),
      workspaceId: WS,
      category: "groceries",
      amount: i + 1,
      day: 1 + (i % 28),
      month: 1 + (i % 12),
      year: 2025,
      isRecurring: false,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now + i).toISOString(),
      deletedAt: deleted ? new Date(now + i).toISOString() : null,
    });
    const rows = Array.from({ length: 3500 }, (_, i) => row(i, i % 10 === 0));
    const pageSize = 1000;
    let page = 0;
    mockAuthFetch.mockImplementation(async () => {
      const slice = rows.slice(page * pageSize, (page + 1) * pageSize);
      page++;
      const last = slice[slice.length - 1];
      return json({
        changes: { expenses: slice, settings: null, businessLedgers: [], businessPayments: [] },
        cursor: last.updatedAt,
        hasMore: page * pageSize < rows.length,
      });
    });

    expect(await pullChanges(WS)).toBe(true);
    expect(page).toBe(4);
    expect(await db.expenses.count()).toBe(rows.filter((r) => !r.deletedAt).length);
  }, 120_000);

  test("simultaneous pulls share one request", async () => {
    mockAuthFetch.mockImplementation(async () =>
      json({ changes: { expenses: [], settings: null, businessLedgers: [], businessPayments: [] }, cursor: "c", hasMore: false }),
    );
    const results = await Promise.all(Array.from({ length: 20 }, () => pullChanges(WS)));
    expect(results.every(Boolean)).toBe(true);
    expect(mockAuthFetch).toHaveBeenCalledTimes(1);
  });

  test("a garbage response fails the pull without corrupting local data", async () => {
    await db.expenses.put({
      id: crypto.randomUUID(), workspaceId: WS, category: "c", amount: 5, day: 1, month: 1, year: 2025,
      isRecurring: false, createdAt: 1, updatedAt: 1, deletedAt: null,
    });
    for (const body of ["not json", "{}", '{"changes":null}', '{"changes":{"expenses":"x"}}']) {
      mockAuthFetch.mockResolvedValueOnce(new Response(body, { status: 200 }));
      expect(await pullChanges(WS)).toBe(false);
    }
    expect(await db.expenses.count()).toBe(1);
  });
});
