/// <reference types="jest" />

/**
 * Sync Engine — per-record ordering. A held mutation (backoff) blocks every
 * later mutation for the same record, so an older edit never lands after a
 * newer one.
 */

const mockAuthFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();
const W = "11111111-1111-4111-8111-111111111111";
const ID_A = "22222222-2222-4222-8222-222222222222";
const ID_B = "33333333-3333-4333-8333-333333333333";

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
import { db } from "@/lib/db";
import { enqueueMutation, pushMutations, makeIdempotencyKey } from "@/lib/syncEngine";

type Sent = { operation: string; id: string; amount?: number };
let sent: Sent[];

function serverOk() {
  mockAuthFetch.mockImplementation(async (_u, init) => {
    const body = JSON.parse(String(init?.body));
    for (const m of body.mutations) {
      sent.push({ operation: m.operation, id: m.id, amount: m.data?.amount });
    }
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

const upsert = (id: string, amount: number) =>
  enqueueMutation({ table: "expenses", operation: "upsert", id, data: { amount }, idempotencyKey: makeIdempotencyKey() }, W);

beforeEach(async () => {
  (global as unknown as { navigator: unknown }).navigator = { onLine: true };
  mockAuthFetch.mockReset();
  sent = [];
  await db.mutations.clear();
});

async function failFirstPush() {
  mockAuthFetch.mockImplementationOnce(async () => { throw new TypeError("Failed to fetch"); });
  await pushMutations(W);
}
const clearBackoff = () => db.mutations.toCollection().modify({ nextRetryAt: 0 });

test("a newer edit waits behind an older one that is in backoff", async () => {
  await upsert(ID_A, 500);
  await failFirstPush();
  await upsert(ID_A, 600);
  serverOk();
  await pushMutations(W);
  expect(sent).toEqual([]);
  await clearBackoff();
  await pushMutations(W);
  expect(sent.map((s) => s.amount)).toEqual([500, 600]);
});

test("a delete enqueued after a failed create is sent after it, in order", async () => {
  await upsert(ID_A, 500);
  await failFirstPush();
  await enqueueMutation({ table: "expenses", operation: "delete", id: ID_A, data: {}, idempotencyKey: makeIdempotencyKey() }, W);
  serverOk();
  await pushMutations(W);
  expect(sent).toEqual([]);
  await clearBackoff();
  await pushMutations(W);
  expect(sent.map((s) => s.operation)).toEqual(["upsert", "delete"]);
});

test("a mutation for a different record is not blocked", async () => {
  await upsert(ID_A, 500);
  await failFirstPush();
  await upsert(ID_B, 700);
  serverOk();
  await pushMutations(W);
  expect(sent).toEqual([{ operation: "upsert", id: ID_B, amount: 700 }]);
});
