/// <reference types="jest" />

/**
 * Sync Engine — first-pull gate. A sign-in on a tab that already ran a
 * signed-out pull must re-arm the gate and the pull time, so recurring logging
 * and roll-over wait for the new account's data.
 */

const mockAuthFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();
const W = "11111111-1111-4111-8111-111111111111";
let mockWid: string | null = null;
let mockAuthed = false;
let authCb: (() => void) | null = null;

jest.mock("@/lib/authClient", () => ({
  authFetch: (...args: [string, RequestInit?]) => mockAuthFetch(...args),
  getActiveWorkspaceId: () => mockWid,
  isAuthenticated: () => mockAuthed,
  subscribeAuth: (cb: () => void) => { authCb = cb; return () => {}; },
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    channel: () => ({ on: () => ({ subscribe: () => {} }), unsubscribe: () => {} }),
    removeChannel: () => {},
  },
}));
jest.mock("@/lib/crypto", () => ({
  encryptJSON: jest.fn((obj: unknown) => Promise.resolve(JSON.stringify(obj))),
  decryptJSON: jest.fn((str: string) => Promise.resolve(JSON.parse(str))),
  hasEncryptionKey: () => false,
}));
jest.mock("@sentry/nextjs", () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  setUser: jest.fn(),
}));

import "fake-indexeddb/auto";
import {
  startSyncEngine, stopSyncEngine, pullChanges, waitForFirstPull, getSyncCounters,
} from "@/lib/syncEngine";

const tick = () => new Promise((r) => setTimeout(r, 20));

async function settled(p: Promise<void>): Promise<boolean> {
  let done = false;
  p.then(() => { done = true; });
  await tick();
  return done;
}

beforeEach(() => {
  const g = global as unknown as Record<string, unknown>;
  g.window = { addEventListener: () => {}, removeEventListener: () => {} };
  g.document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "hidden" };
  (global as unknown as { navigator: unknown }).navigator = { onLine: true };
  mockAuthFetch.mockReset();
  mockWid = null;
  mockAuthed = false;
  authCb = null;
});
afterEach(() => {
  stopSyncEngine();
  const g = global as unknown as Record<string, unknown>;
  delete g.window;
  delete g.document;
});

test("sign-in re-arms the first-pull gate and the pull time", async () => {
  startSyncEngine();
  expect(authCb).not.toBeNull();

  // Signed out: a pull resolves the gate without any data.
  await pullChanges();
  expect(await settled(waitForFirstPull())).toBe(true);
  expect(getSyncCounters().lastPullAt).toBe(0);

  // Now an account signs in; its pull is held open until we let it finish.
  let release!: (r: Response) => void;
  mockAuthFetch.mockImplementation(() => new Promise<Response>((r) => { release = r; }));
  mockWid = W;
  mockAuthed = true;
  authCb!();

  const gate = waitForFirstPull();
  expect(await settled(gate)).toBe(false);
  expect(getSyncCounters().lastPullAt).toBe(0);

  release(new Response(JSON.stringify({
    changes: { expenses: [], settings: null, businessLedgers: [], businessPayments: [] },
    cursor: new Date().toISOString(),
    hasMore: false,
  }), { status: 200 }));
  await tick();
  await tick();
  expect(await settled(gate)).toBe(true);
  expect(getSyncCounters().lastPullAt).toBeGreaterThan(0);
});

test("sign-out does not re-arm the gate", async () => {
  mockWid = W;
  mockAuthed = true;
  mockAuthFetch.mockImplementation(async () => new Response(JSON.stringify({
    changes: { expenses: [], settings: null, businessLedgers: [], businessPayments: [] },
    cursor: new Date().toISOString(),
    hasMore: false,
  }), { status: 200 }));
  startSyncEngine();
  await pullChanges();
  expect(await settled(waitForFirstPull())).toBe(true);

  mockWid = null;
  mockAuthed = false;
  authCb!();
  expect(await settled(waitForFirstPull())).toBe(true);
});
