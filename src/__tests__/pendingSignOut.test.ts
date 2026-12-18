/// <reference types="jest" />
import { hasPendingSignOut, markPendingSignOut, endServerSession } from "@/lib/pendingSignOut";

const store = new Map<string, string>();
(global as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
} as Storage;

beforeEach(() => {
  store.clear();
  (global as unknown as { fetch: unknown }).fetch = jest.fn();
});

test("a sign-out can be remembered and forgotten", () => {
  expect(hasPendingSignOut()).toBe(false);
  markPendingSignOut(true);
  expect(hasPendingSignOut()).toBe(true);
  markPendingSignOut(false);
  expect(hasPendingSignOut()).toBe(false);
});

test("ending the server session sends the cookie and needs no token", async () => {
  (global.fetch as jest.Mock).mockResolvedValue({ ok: true });
  expect(await endServerSession()).toBe(true);
  expect(global.fetch).toHaveBeenCalledWith("/api/auth/logout", { method: "POST", credentials: "include" });
});

test("offline, it reports failure instead of throwing", async () => {
  (global.fetch as jest.Mock).mockRejectedValue(new TypeError("Failed to fetch"));
  expect(await endServerSession()).toBe(false);
});
