/// <reference types="jest" />
/**
 * Settings sync: a fast device clock must not overwrite other devices' changes,
 * and a change still waiting in the queue is left to push itself.
 */
const W = "11111111-1111-4111-8111-111111111111";
const store = new Map<string, string>();
(global as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  get length() {
    return store.size;
  },
} as Storage;
(global as unknown as { window: unknown }).window = global;

let mockSkew = 0;
jest.mock("@/lib/authClient", () => ({
  getActiveWorkspaceId: () => "11111111-1111-4111-8111-111111111111",
  isAuthenticated: () => true,
  authFetch: jest.fn(),
}));
jest.mock("@/lib/syncEngine", () => ({
  makeIdempotencyKey: () => "k",
  enqueueMutation: jest.fn(),
  trySyncPush: jest.fn(),
  getClockSkewMs: () => mockSkew,
}));
jest.mock("@/lib/crypto", () => ({ hasEncryptionKey: () => false, encryptJSON: jest.fn(), decryptJSON: jest.fn() }));

import "fake-indexeddb/auto";
import { db } from "@/lib/db";
import { resolveLocalNewer } from "@/hooks/settingsSync";
import { DEFAULT_SETTINGS, setCurrentUserId, _getSnapshot } from "@/hooks/settingsStore";
import type { UserSettings } from "@/types";
import { readSource } from "./helpers/contractAssertions";

const remote: UserSettings = { ...DEFAULT_SETTINGS, salary: 40000, wishlist: [], updatedAt: 1_700_000_000_000 };
const local: UserSettings = { ...DEFAULT_SETTINGS, salary: 40000, updatedAt: 1_700_086_400_000 }; // a day "newer"

beforeEach(async () => {
  store.clear();
  mockSkew = 0;
  setCurrentUserId("u1");
  await db.mutations.clear();
});

const queueSettingsPatch = () =>
  db.mutations.add({
    workspaceId: W,
    table: "workspace_settings",
    operation: "upsert",
    id: W,
    data: { salary: 1 },
    idempotencyKey: "k1",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: Date.now(),
  } as never);

test("a clock a day fast adopts the account's copy and pushes nothing", async () => {
  mockSkew = 86_400_000;
  const push = jest.fn();
  await resolveLocalNewer(local, remote, "u1", push);
  expect(push).not.toHaveBeenCalled();
  expect(_getSnapshot().updatedAt).toBe(remote.updatedAt);
});

test("a change already waiting in the queue is not pushed over", async () => {
  await queueSettingsPatch();
  const push = jest.fn();
  await resolveLocalNewer(local, remote, "u1", push);
  expect(push).not.toHaveBeenCalled();
});

test("an honest clock with nothing queued keeps today's behaviour: push local", async () => {
  const push = jest.fn();
  await resolveLocalNewer(local, remote, "u1", push);
  expect(push).toHaveBeenCalledWith(local);
});

test("no salary value is written to the console by settings code", () => {
  for (const f of ["hooks/settingsStore.ts", "hooks/useSettings.ts", "hooks/settingsSync.ts"]) {
    const logs = readSource(f).split("\n").filter((l) => l.includes("console.log"));
    for (const l of logs) expect(l).not.toMatch(/salary[=:]\s*\$\{|\$\{[^}]*\.salary[^}]*\}|\$\{bestKnownSalary\}/);
  }
});

test("the pull records the server clock", () => {
  const src = readSource("lib/syncEngine.ts");
  expect(src).toContain("export function getClockSkewMs()");
  expect(src).toContain('headers?.get("date")');
});
