/// <reference types="jest" />
import "fake-indexeddb/auto";

const store = new Map<string, string>();
(global as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

const mockPush = jest.fn<Promise<number>, [string?]>();
jest.mock("@/lib/syncEngine", () => ({ pushMutations: (id?: string) => mockPush(id) }));

import { db } from "@/lib/db";
import { wipeForSignOut, signOutNote } from "@/lib/localWipe";
import { readSource } from "./helpers/contractAssertions";

const W = "11111111-1111-4111-8111-111111111111";
const W2 = "22222222-2222-4222-8222-222222222222";

const addExpense = (workspaceId: string, id: string) =>
  db.expenses.put({
    id, workspaceId, category: "food", amount: 10, day: 1, month: 12, year: 2026,
    isRecurring: false, createdAt: 1, updatedAt: 1, deletedAt: null,
  } as never);
const addMutation = (workspaceId: string, key: string) =>
  db.mutations.add({
    workspaceId, table: "expenses", operation: "upsert", id: key, data: {}, idempotencyKey: key,
    attempts: 0, nextRetryAt: 0, lastError: null, createdAt: 1,
  } as never);

beforeEach(async () => {
  store.clear();
  mockPush.mockReset();
  await db.expenses.clear();
  await db.mutations.clear();
});

test("nothing waiting: this account's rows are removed", async () => {
  await addExpense(W, "e1");
  await addExpense(W2, "e2");
  const r = await wipeForSignOut([W]);
  expect(r).toEqual({ unsynced: 0 });
  expect(await db.expenses.where("workspaceId").equals(W).count()).toBe(0);
  expect(await db.expenses.where("workspaceId").equals(W2).count()).toBe(1);
  expect(mockPush).not.toHaveBeenCalled();
});

test("waiting changes that the push cannot send: everything is kept", async () => {
  await addExpense(W, "e1");
  await addMutation(W, "m1");
  await addMutation(W, "m2");
  mockPush.mockResolvedValue(0);
  const r = await wipeForSignOut([W]);
  expect(r.unsynced).toBe(2);
  expect(await db.expenses.count()).toBe(1);
  expect(await db.mutations.count()).toBe(2);
});

test("a push that throws also keeps everything", async () => {
  await addExpense(W, "e1");
  await addMutation(W, "m1");
  mockPush.mockRejectedValue(new TypeError("Failed to fetch"));
  const r = await wipeForSignOut([W]);
  expect(r.unsynced).toBe(1);
  expect(await db.expenses.count()).toBe(1);
});

test("waiting changes that the push does send: then the device is wiped", async () => {
  await addExpense(W, "e1");
  await addMutation(W, "m1");
  mockPush.mockImplementation(async () => {
    await db.mutations.clear();
    return 1;
  });
  const r = await wipeForSignOut([W]);
  expect(r).toEqual({ unsynced: 0 });
  expect(await db.expenses.count()).toBe(0);
});

test("no workspaces: nothing to do", async () => {
  expect(await wipeForSignOut([])).toEqual({ unsynced: 0 });
});

test("the note and the wiring", () => {
  expect(signOutNote(3)).toContain("3 changes haven't reached your account yet");
  expect(signOutNote(1)).toContain("1 change hasn't");
  const auth = readSource("components/providers/AuthProvider.tsx");
  expect(auth).toContain("wipeForSignOut(");
  expect(auth.indexOf("wipeForSignOut(")).toBeLessThan(auth.indexOf("await endServerSession()"));
});

test("the note is written inside logout, before the auth state is cleared", () => {
  const auth = readSource("components/providers/AuthProvider.tsx");
  const start = auth.indexOf("const logout = useCallback(");
  const body = auth.slice(start, auth.indexOf("}, []);", start));
  expect(body).toContain("sessionStorage.setItem(SIGN_OUT_NOTE_KEY, signOutNote(unsynced))");
  const write = body.indexOf("SIGN_OUT_NOTE_KEY");
  expect(write).toBeGreaterThan(body.indexOf("wipeForSignOut("));
  expect(write).toBeLessThan(body.indexOf("setAuthState("));
  expect(write).toBeLessThan(body.indexOf("clearAuthState("));
  // The two buttons no longer write it (it would land after the sign-in screen read it).
  expect(readSource("components/you/YouScreen.tsx")).not.toContain("sessionStorage.setItem");
  expect(readSource("components/you/YouNav.tsx")).not.toContain("sessionStorage.setItem");
});

test("the sign-in screen shows the note calmly, not as an error", () => {
  const src = readSource("components/welcome/SignInScreen.tsx");
  expect(src).toContain('<Said tone="note">{note}</Said>');
  expect(src).toContain("const [error, setError] = useState<string | null>(null);");
});
