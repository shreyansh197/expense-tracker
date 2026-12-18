/// <reference types="jest" />

/**
 * An edit queued while the encryption key was present must never be sent to
 * the server undecrypted. Without the key (sign-out then sign-in, a new tab)
 * it stays queued until the key is back.
 */

const mockAuthFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();
const W = "11111111-1111-4111-8111-111111111111";
const ID_A = "22222222-2222-4222-8222-222222222222";

let keyPresent = false;
const mockStoreKey = jest.fn(() => { keyPresent = true; });

jest.mock("@/lib/authClient", () => ({
  authFetch: (...args: [string, RequestInit?]) => mockAuthFetch(...args),
  getActiveWorkspaceId: () => "11111111-1111-4111-8111-111111111111",
  isAuthenticated: () => true,
  subscribeAuth: () => () => {},
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    channel: () => ({ on: () => ({ subscribe: () => {} }), unsubscribe: () => {} }),
    removeChannel: () => {},
  },
}));
jest.mock("@/lib/crypto", () => ({
  encryptJSON: jest.fn((obj: unknown) => Promise.resolve("enc:" + JSON.stringify(obj))),
  // Mirrors the real behaviour: without a key the ciphertext comes back as-is
  // and parsing it fails.
  decryptJSON: jest.fn((str: string) =>
    Promise.resolve(JSON.parse(keyPresent ? str.slice(4) : str))),
  hasEncryptionKey: () => keyPresent,
  storeEncryptionKey: () => mockStoreKey(),
}));
jest.mock("@sentry/nextjs", () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  setUser: jest.fn(),
}));

import "fake-indexeddb/auto";
import { db } from "@/lib/db";
import { pushMutations, makeIdempotencyKey } from "@/lib/syncEngine";

let posted: Array<{ data: Record<string, unknown> }>;

function serverOk(keyStatus = 500) {
  mockAuthFetch.mockImplementation(async (url, init) => {
    if (url === "/api/auth/encryption-key") {
      return keyStatus === 200
        ? new Response(JSON.stringify({ key: "abc" }), { status: 200 })
        : new Response("{}", { status: keyStatus });
    }
    const body = JSON.parse(String(init?.body));
    for (const m of body.mutations) posted.push({ data: m.data });
    return new Response(
      JSON.stringify({
        results: body.mutations.map((m: { idempotencyKey: string; id: string }) => ({
          idempotencyKey: m.idempotencyKey, status: "applied", id: m.id,
        })),
      }),
      { status: 200 },
    );
  });
}

async function queueEncrypted(amount: number) {
  await db.mutations.add({
    table: "expenses",
    operation: "upsert",
    id: ID_A,
    data: { __enc: "enc:" + JSON.stringify({ amount }) },
    idempotencyKey: makeIdempotencyKey(),
    workspaceId: W,
    createdAt: Date.now(),
    retries: 0,
  } as never);
}

beforeEach(async () => {
  (global as unknown as { navigator: unknown }).navigator = { onLine: true };
  mockAuthFetch.mockReset();
  mockStoreKey.mockClear();
  posted = [];
  keyPresent = false;
  await db.mutations.clear();
});

test("an encrypted change with no key is not sent and stays queued", async () => {
  await queueEncrypted(750);
  serverOk(500);
  const applied = await pushMutations(W);
  expect(applied).toBe(0);
  expect(posted).toEqual([]);
  expect(await db.mutations.count()).toBe(1);
});

test("the key is fetched first, then the change is sent decrypted", async () => {
  await queueEncrypted(750);
  serverOk(200);
  const applied = await pushMutations(W);
  expect(mockStoreKey).toHaveBeenCalled();
  expect(applied).toBe(1);
  expect(posted).toEqual([{ data: { amount: 750 } }]);
  expect(await db.mutations.count()).toBe(0);
});
