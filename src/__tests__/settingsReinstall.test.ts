/// <reference types="jest" />
/**
 * A reinstall must never wipe the account's settings.
 *
 * Dec 2026: removing the home-screen app and adding it again (to pick up
 * the new icon) started the phone on DEFAULT_SETTINGS. The sign-in
 * screen's budget was then saved, and every settings save sent the WHOLE
 * object — so the account's recurring payments and custom categories were
 * overwritten with empty lists. These tests run the real store and push.
 */

const store = new Map<string, string>();
(global as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;
(global as unknown as { window: unknown }).window = global;

const enqueued: { data: Record<string, unknown> }[] = [];
jest.mock("@/lib/authClient", () => ({
  getActiveWorkspaceId: () => "11111111-1111-4111-8111-111111111111",
  isAuthenticated: () => true,
  authFetch: jest.fn(),
}));
jest.mock("@/lib/db", () => ({ db: { settings: { put: jest.fn(async () => {}), get: jest.fn(async () => null) } } }));
jest.mock("@/lib/syncEngine", () => ({
  makeIdempotencyKey: () => "k",
  enqueueMutation: jest.fn(async (m: { data: Record<string, unknown> }) => void enqueued.push(m)),
  trySyncPush: jest.fn(),
}));
jest.mock("@/lib/crypto", () => ({ hasEncryptionKey: () => false, encryptJSON: jest.fn(), decryptJSON: jest.fn() }));

import { pushToApi, adoptRemote } from "@/hooks/settingsSync";
import { DEFAULT_SETTINGS, setCurrentUserId, isSeeded, addUnseededPatch, _getSnapshot, storageKeyForUser } from "@/hooks/settingsStore";
import type { UserSettings } from "@/types";

const ACCOUNT: UserSettings = {
  ...DEFAULT_SETTINGS,
  salary: 40000,
  customCategories: [{ id: "pet-care-k3f9", label: "Pet care", color: "#468313", bgColor: "#46831320", icon: "Tag" }],
  recurringExpenses: [{ id: "r1", category: "bills", amount: 15000, day: 1, remark: "Rent", frequency: "monthly", active: true, createdAt: 1 }],
  updatedAt: 1_700_000_000_000,
};

beforeEach(() => {
  store.clear();
  enqueued.length = 0;
});

describe("a fresh install (no settings on this phone yet)", () => {
  test("is not seeded, and never sends its whole (empty) settings", async () => {
    setCurrentUserId("u-fresh");
    expect(isSeeded()).toBe(false);
    await pushToApi({ ...DEFAULT_SETTINGS, salary: 25000, updatedAt: Date.now() });
    expect(enqueued).toHaveLength(0);
  });

  test("an ordinary change sends only the fields it changed", async () => {
    setCurrentUserId("u-fresh2");
    await pushToApi({ ...DEFAULT_SETTINGS, salary: 25000, updatedAt: Date.now() }, ["salary"]);
    expect(enqueued).toHaveLength(1);
    expect(Object.keys(enqueued[0].data)).toEqual(["salary"]);
    expect(enqueued[0].data).not.toHaveProperty("recurringExpenses");
    expect(enqueued[0].data).not.toHaveProperty("customCategories");
  });

  test("takes the account's settings when they arrive, keeping what was changed here meanwhile", () => {
    setCurrentUserId("u-fresh3");
    addUnseededPatch({ currency: "USD" });
    const merged = adoptRemote(ACCOUNT, "u-fresh3");
    expect(merged.recurringExpenses).toHaveLength(1);
    expect(merged.customCategories[0].label).toBe("Pet care");
    expect(merged.currency).toBe("USD");
    expect(isSeeded("u-fresh3")).toBe(true);
    expect(_getSnapshot().recurringExpenses).toHaveLength(1);
  });
});

describe("a phone that already had settings before this version", () => {
  test("counts as seeded, so its repair pushes still work", async () => {
    store.set(storageKeyForUser("u-old"), JSON.stringify(ACCOUNT));
    setCurrentUserId("u-old");
    expect(isSeeded()).toBe(true);
    await pushToApi({ ...ACCOUNT, updatedAt: Date.now() });
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0].data).toHaveProperty("recurringExpenses");
  });
});

describe("the sign-in budget on a reinstall", () => {
  test("waits for the account, and only fills a budget the account lacks", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("fs") as typeof import("fs");
    const shell = fs.readFileSync(require.resolve("@/components/layout/AppShell"), "utf8");
    expect(shell).toContain("waitForFirstPull()");
    expect(shell).toContain("if (!(getSettingsSnapshot().salary > 0)) void updateSettings(updates);");
  });
});
