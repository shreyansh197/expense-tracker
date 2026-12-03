/// <reference types="jest" />

const WS = "ws-ops-001";
const OTHER_WS = "ws-ops-002";

jest.mock("@/lib/authClient", () => ({
  authFetch: jest.fn(),
  getActiveWorkspaceId: () => WS,
  isAuthenticated: () => true,
  subscribeAuth: () => () => {},
}));
jest.mock("@/lib/supabase", () => ({
  supabase: { channel: () => ({ on: () => ({ subscribe: () => {} }), unsubscribe: () => {} }), removeChannel: () => {} },
}));
// Real WebCrypto resolves outside Dexie's zone. Encrypting inside a transaction strands the
// queue write and deadlocks the transaction in a browser, so the mock records where it ran.
const mockHasKey = jest.fn(() => false);
const mockEncryptedInTransaction: boolean[] = [];
jest.mock("@/lib/crypto", () => ({
  encryptJSON: jest.fn(async (o: unknown) => {
    mockEncryptedInTransaction.push(jest.requireActual("dexie").default.currentTransaction != null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return `enc:${JSON.stringify(o)}`;
  }),
  decryptJSON: jest.fn(async (s: string) => JSON.parse(s.replace(/^enc:/, ""))),
  hasEncryptionKey: () => mockHasKey(),
}));
jest.mock("@sentry/nextjs", () => ({ captureException: jest.fn(), setUser: jest.fn() }));
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  useCallback: (callback: unknown) => callback,
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
jest.mock("@/hooks/useDexieQuery", () => ({ useDexieQuery: () => [] }));

import "fake-indexeddb/auto";
import Dexie from "dexie";
import { db } from "@/lib/db";
import { reassignExpenseCategory } from "@/lib/expenseOps";
import { useExpenses } from "@/hooks/useExpenses";

const expense = (over: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  workspaceId: WS,
  category: "food-1234",
  amount: 10,
  day: 1,
  month: 3,
  year: 2025,
  isRecurring: false,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  ...over,
});

beforeEach(async () => {
  mockHasKey.mockReturnValue(false);
  mockEncryptedInTransaction.length = 0;
  await db.expenses.clear();
  await db.mutations.clear();
  await db.calcCache.clear();
});

describe("reassignExpenseCategory (category merge)", () => {
  test("moves matching expenses and queues one sync mutation per expense", async () => {
    const moved = [expense(), expense(), expense({ month: 4 })];
    const untouched = [
      expense({ category: "groceries" }),
      expense({ workspaceId: OTHER_WS }),
      expense({ deletedAt: 5 }),
    ];
    await db.expenses.bulkPut([...moved, ...untouched]);

    expect(await reassignExpenseCategory(WS, "food-1234", "groceries")).toBe(3);

    for (const e of moved) expect((await db.expenses.get(e.id))?.category).toBe("groceries");
    expect((await db.expenses.get(untouched[1].id))?.category).toBe("food-1234"); // other workspace
    expect((await db.expenses.get(untouched[2].id))?.category).toBe("food-1234"); // deleted row

    const queued = await db.mutations.toArray();
    expect(queued).toHaveLength(3);
    expect(new Set(queued.map((m) => m.id))).toEqual(new Set(moved.map((e) => e.id)));
    for (const m of queued) {
      expect(m).toMatchObject({ table: "expenses", operation: "upsert", workspaceId: WS, data: { category: "groceries" } });
    }
    expect(new Set(queued.map((m) => m.idempotencyKey)).size).toBe(3);
  });

  describe("expense actions with an encryption key (async encryption)", () => {
    beforeEach(() => mockHasKey.mockReturnValue(true));

    const input = { category: "groceries", amount: 10, day: 1, month: 3, year: 2025, isRecurring: false };

    test("add and update encrypt before opening the transaction", async () => {
      const hook = useExpenses(3, 2025);
      await hook.addExpense(input);
      const [row] = await db.expenses.toArray();
      await hook.updateExpense(row.id, { amount: 11 });
      expect(mockEncryptedInTransaction).toEqual([false, false]);
    });

    test("category merge encrypts before opening the transaction", async () => {
      await db.expenses.bulkPut([expense(), expense()]);
      await reassignExpenseCategory(WS, "food-1234", "groceries");
      expect(mockEncryptedInTransaction).toEqual([false, false]);
    });

    test("add commits promptly and queues an encrypted mutation", async () => {
      const hook = useExpenses(3, 2025);
      await hook.addExpense(input);
      const [row] = await db.expenses.toArray();
      expect(row).toMatchObject({ category: "groceries", amount: 10 });
      const queued = await db.mutations.toArray();
      expect(queued).toHaveLength(1);
      expect(queued[0]).toMatchObject({ operation: "upsert", id: row.id });
      expect(typeof queued[0].data.__enc).toBe("string");
      expect(queued[0].data.__enc).toMatch(/^enc:\{"category":"groceries"/); // encrypted once, not twice
    }, 5000);

    test("update commits promptly and queues an encrypted mutation", async () => {
      const e = expense();
      await db.expenses.put(e);
      await useExpenses(3, 2025).updateExpense(e.id, { amount: 99 });
      expect((await db.expenses.get(e.id))?.amount).toBe(99);
      expect(await db.mutations.count()).toBe(1);
    }, 5000);

    test("delete removes the expense and queues the delete", async () => {
      const e = expense();
      await db.expenses.put(e);
      await useExpenses(3, 2025).deleteExpense(e.id);
      expect(await db.expenses.get(e.id)).toBeUndefined();
      expect((await db.mutations.toArray()).map((m) => [m.operation, m.id])).toEqual([["delete", e.id]]);
    }, 5000);

    test("bulk delete queues one delete per expense", async () => {
      const rows = [expense(), expense(), expense()];
      await db.expenses.bulkPut(rows);
      await useExpenses(3, 2025).deleteExpenses(rows.map((r) => r.id));
      expect(await db.expenses.count()).toBe(0);
      expect(await db.mutations.count()).toBe(3);
    }, 5000);

    test("category merge queues every change", async () => {
      await db.expenses.bulkPut([expense(), expense()]);
      expect(await reassignExpenseCategory(WS, "food-1234", "groceries")).toBe(2);
      expect(await db.mutations.count()).toBe(2);
    }, 5000);

    test("a failed queue write still rolls the whole action back", async () => {
      const e = expense();
      await db.expenses.put(e);
      const add = jest.spyOn(db.mutations, "add").mockRejectedValue(new Error("queue full"));
      try {
        await expect(useExpenses(3, 2025).deleteExpense(e.id)).rejects.toThrow("queue full");
        expect(await db.expenses.get(e.id)).toEqual(e);
      } finally { add.mockRestore(); }
    }, 5000);
  });

  describe("expense actions preserve sync queue atomicity", () => {
    test("an add cannot leave an unqueued expense when queue storage fails", async () => {
      const add = jest.spyOn(db.mutations, "add").mockRejectedValue(new Error("queue full"));
      try {
        await expect(useExpenses(3, 2025).addExpense({
          category: "groceries", amount: 10, day: 1, month: 3, year: 2025, isRecurring: false,
        })).rejects.toThrow("queue full");
        expect(await db.expenses.count()).toBe(0);
      } finally { add.mockRestore(); }
    });

    test("a delete cannot lose a local expense when queue storage fails", async () => {
      const e = expense();
      await db.expenses.put(e);
      const add = jest.spyOn(db.mutations, "add").mockRejectedValue(new Error("queue full"));
      try {
        await expect(useExpenses(3, 2025).deleteExpense(e.id)).rejects.toThrow("queue full");
        expect(await db.expenses.get(e.id)).toEqual(e);
      } finally { add.mockRestore(); }
    });

    test("an update cannot touch an expense from another workspace", async () => {
      const e = expense({ workspaceId: OTHER_WS });
      await db.expenses.put(e);
      await expect(useExpenses(3, 2025).updateExpense(e.id, { amount: 50 })).rejects.toThrow();
      expect(await db.expenses.get(e.id)).toEqual(e);
      expect(await db.mutations.count()).toBe(0);
    });
  });

  test("bumps updatedAt so the change wins last-writer-wins merges", async () => {
    const e = expense();
    await db.expenses.put(e);
    await reassignExpenseCategory(WS, "food-1234", "groceries");
    expect((await db.expenses.get(e.id))!.updatedAt).toBeGreaterThan(e.updatedAt);
  });

  test("invalidates cached calculations for every affected month only", async () => {
    await db.expenses.bulkPut([expense({ month: 3 }), expense({ month: 4 })]);
    await db.calcCache.bulkPut([
      { key: `${WS}-3-2025` }, { key: `${WS}-4-2025` }, { key: `${WS}-5-2025` },
    ] as never[]);
    await reassignExpenseCategory(WS, "food-1234", "groceries");
    expect((await db.calcCache.toArray()).map((r) => (r as { key: string }).key)).toEqual([`${WS}-5-2025`]);
  });

  test("merging a category into itself, or an empty one, queues nothing", async () => {
    await db.expenses.put(expense());
    expect(await reassignExpenseCategory(WS, "food-1234", "food-1234")).toBe(0);
    expect(await reassignExpenseCategory(WS, "nothing-here", "groceries")).toBe(0);
    expect(await db.mutations.count()).toBe(0);
  });

  test("rolls back expense changes and queued mutations when queueing fails", async () => {
    const rows = [expense(), expense()];
    await db.expenses.bulkPut(rows);
    const add = jest.spyOn(db.mutations, "add");
    const originalAdd = add.getMockImplementation();
    let calls = 0;
    add.mockImplementation(function (...args) {
      if (++calls === 2) return Dexie.Promise.reject(new Error("queue full"));
      return originalAdd!.apply(db.mutations, args);
    });
    try {
      await expect(reassignExpenseCategory(WS, "food-1234", "groceries")).rejects.toThrow("queue full");
      expect((await db.expenses.toArray()).map((e) => e.category)).toEqual(["food-1234", "food-1234"]);
      expect(await db.mutations.count()).toBe(0);
    } finally {
      add.mockRestore();
    }
  });
});
