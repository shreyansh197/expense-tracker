/// <reference types="jest" />
/**
 * Abuse cases against /api/sync/commit, /api/sync/changes and the other
 * workspace-scoped routes, with the REAL guards (real JWT, real membership
 * lookup) over an in-memory database. Attacker = user A in workspace A;
 * victim = user B in workspace B.
 */
import { makeFakePrisma, TEST_JWT_SECRET } from "./helpers/fakeDb";

process.env.JWT_SECRET = TEST_JWT_SECRET;

const fake = makeFakePrisma();
jest.mock("@/lib/server/prisma", () => ({ prisma: fake.prisma }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => {}) }));
jest.mock("@/lib/server/ensureSyncColumns", () => ({ ensureSyncColumns: jest.fn(async () => {}) }));

import { NextRequest } from "next/server";
import { signAccessToken } from "@/lib/server/tokens";
import { POST as commit } from "@/app/api/sync/commit/route";
import { GET as changes } from "@/app/api/sync/changes/route";
import { DELETE as wipeWorkspace } from "@/app/api/workspaces/[id]/data/route";
import { DELETE as revokeSession } from "@/app/api/sessions/[id]/route";
import { POST as subscribe } from "@/app/api/push/subscribe/route";

const WS_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WS_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VICTIM_EXPENSE = "b0000000-0000-4000-8000-000000000001";
const VICTIM_LEDGER = "b0000000-0000-4000-8000-000000000002";
const VICTIM_PAYMENT = "b0000000-0000-4000-8000-000000000003";
const VICTIM_SESSION = "b0000000-0000-4000-8000-000000000004";
const MY_EXPENSE = "a0000000-0000-4000-8000-000000000001";

let tokenA = "";

beforeAll(async () => {
  tokenA = await signAccessToken({ userId: "user-a", sessionId: "sess-a", deviceId: "dev-a", workspaceId: WS_A });
});

beforeEach(() => {
  for (const t of Object.values(fake.tables)) t.length = 0;
  fake.tables.session.push(
    { id: "sess-a", userId: "user-a", deviceId: "dev-a", revokedAt: null, expiresAt: new Date(Date.now() + 1e9) },
    { id: VICTIM_SESSION, userId: "user-b", deviceId: "dev-b", revokedAt: null, expiresAt: new Date(Date.now() + 1e9) },
  );
  fake.tables.membership.push(
    { userId: "user-a", workspaceId: WS_A, role: "OWNER" },
    { userId: "user-b", workspaceId: WS_B, role: "OWNER" },
  );
  fake.tables.expense.push(
    { id: VICTIM_EXPENSE, workspaceId: WS_B, category: "rent", amount: 25000, day: 1, month: 1, year: 2026, remark: "secret", version: 1, updatedAt: new Date(), deletedAt: null, createdAt: new Date() },
    { id: MY_EXPENSE, workspaceId: WS_A, category: "food", amount: 100, day: 1, month: 1, year: 2026, remark: null, version: 1, updatedAt: new Date(), deletedAt: null, createdAt: new Date() },
  );
  fake.tables.businessLedger.push({ id: VICTIM_LEDGER, workspaceId: WS_B, name: "Client", expectedAmount: 1000, deletedAt: null, version: 1, updatedAt: new Date(), createdAt: new Date() });
  fake.tables.businessPayment.push({ id: VICTIM_PAYMENT, workspaceId: WS_B, ledgerId: VICTIM_LEDGER, amount: 10, date: new Date(), deletedAt: null, version: 1, updatedAt: new Date(), createdAt: new Date() });
});

const auth = (extra: Record<string, string> = {}) => ({ authorization: `Bearer ${tokenA}`, ...extra });
const post = (body: unknown) =>
  commit(new NextRequest("http://localhost/api/sync/commit", { method: "POST", headers: auth({ "content-type": "application/json" }), body: JSON.stringify(body) }));
const key = () => crypto.randomUUID().slice(0, 32);
const victimExpense = () => fake.tables.expense.find((e) => e.id === VICTIM_EXPENSE)!;

describe("IDOR across workspaces", () => {
  test("SAFE: committing into a workspace I am not a member of is 403", async () => {
    const res = await post({ workspaceId: WS_B, mutations: [{ table: "expenses", operation: "delete", id: VICTIM_EXPENSE, data: {}, idempotencyKey: key() }] });
    expect(res.status).toBe(403);
    expect(victimExpense().deletedAt).toBeNull();
  });

  test("SAFE: editing a victim's expense id from my own workspace is refused and changes nothing", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: VICTIM_EXPENSE, data: { amount: 1, remark: "pwned" }, idempotencyKey: key() }] });
    const body = await res.json();
    expect(body.results[0]).toMatchObject({ status: "error", error: "Access denied" });
    expect(victimExpense()).toMatchObject({ amount: 25000, remark: "secret", workspaceId: WS_B });
  });

  test("SAFE: the id in data cannot override the checked id (mutation.id mine, data.id victim's)", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: MY_EXPENSE, data: { id: VICTIM_EXPENSE, amount: 1 }, idempotencyKey: key() }] });
    expect((await res.json()).results[0].status).toBe("applied");
    expect(victimExpense().amount).toBe(25000);
  });

  test("SAFE: deleting a victim's expense/ledger/payment by id from my workspace changes nothing", async () => {
    await post({
      workspaceId: WS_A,
      mutations: [
        { table: "expenses", operation: "delete", id: VICTIM_EXPENSE, data: {}, idempotencyKey: key() },
        { table: "business_ledgers", operation: "delete", id: VICTIM_LEDGER, data: {}, idempotencyKey: key() },
        { table: "business_payments", operation: "delete", id: VICTIM_PAYMENT, data: {}, idempotencyKey: key() },
      ],
    });
    expect(victimExpense().deletedAt).toBeNull();
    expect(fake.tables.businessLedger[0].deletedAt).toBeNull();
    expect(fake.tables.businessPayment[0].deletedAt).toBeNull();
  });

  test("SAFE: a payment into a victim's ledger is refused", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "business_payments", operation: "upsert", id: crypto.randomUUID(), data: { ledgerId: VICTIM_LEDGER, amount: 5, date: "2026-01-01" }, idempotencyKey: key() }] });
    expect((await res.json()).results[0].status).toBe("error");
    expect(fake.tables.businessPayment).toHaveLength(1);
  });

  test("SAFE: a payment WITHOUT id into a victim's ledger is refused", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "business_payments", operation: "upsert", data: { ledgerId: VICTIM_LEDGER, amount: 5, date: "2026-01-01" }, idempotencyKey: key() }] });
    expect((await res.json()).results[0].status).toBe("error");
  });

  test("SAFE: pulling another workspace's changes is 403", async () => {
    const res = await changes(new NextRequest(`http://localhost/api/sync/changes?workspaceId=${WS_B}`, { headers: auth() }));
    expect(res.status).toBe(403);
  });

  test("SAFE: pulling my own changes returns only my rows", async () => {
    const res = await changes(new NextRequest(`http://localhost/api/sync/changes?workspaceId=${WS_A}`, { headers: auth() }));
    const body = await res.json();
    expect(body.changes.expenses.map((e: { id: string }) => e.id)).toEqual([MY_EXPENSE]);
  });

  test("SAFE: wiping another workspace's data is 403", async () => {
    const res = await wipeWorkspace(new NextRequest(`http://localhost/api/workspaces/${WS_B}/data`, { method: "DELETE", headers: auth() }), { params: Promise.resolve({ id: WS_B }) });
    expect(res.status).toBe(403);
    expect(fake.tables.expense.some((e) => e.id === VICTIM_EXPENSE)).toBe(true);
  });

  test("SAFE: revoking another user's session is 404 and does nothing", async () => {
    const res = await revokeSession(new NextRequest(`http://localhost/api/sessions/${VICTIM_SESSION}`, { method: "DELETE", headers: auth() }), { params: Promise.resolve({ id: VICTIM_SESSION }) });
    expect(res.status).toBe(404);
    expect(fake.tables.session.find((s) => s.id === VICTIM_SESSION)!.revokedAt).toBeNull();
  });

  test("SAFE: subscribing push for a workspace I am not in is 403", async () => {
    const res = await subscribe(new NextRequest("http://localhost/api/push/subscribe", {
      method: "POST", headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({ workspaceId: WS_B, subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "k", auth: "a" } } }),
    }));
    expect(res.status).toBe(403);
  });
});

describe("Input validation and robustness", () => {
  // OPEN: WP4 (not yet implemented).
  test.skip("SAFE: a non-UUID path id is a 4xx, not an unhandled exception (API-04)", async () => {
    // The fake DB accepts any id; Postgres would throw P2023 on a non-UUID. Model that.
    const orig = fake.prisma.session.findFirst;
    fake.prisma.session.findFirst = async () => { throw Object.assign(new Error("Inconsistent column data: Error creating UUID"), { code: "P2023" }); };
    let status: number | "threw" = "threw";
    try {
      const res = await revokeSession(new NextRequest("http://localhost/api/sessions/not-a-uuid", { method: "DELETE", headers: auth() }), { params: Promise.resolve({ id: "not-a-uuid" }) });
      status = res.status;
    } catch { /* unhandled → Next answers 500 */ }
    fake.prisma.session.findFirst = orig;
    expect(status).not.toBe("threw");
  });

  test("SAFE: a still-encrypted change ({__enc}) is refused with 400 (SYNC-01 server layer)", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: MY_EXPENSE, data: { __enc: "enc:aaa:bbb" }, idempotencyKey: key() }] });
    expect(res.status).toBe(400);
  });

  // OPEN: WP4 (deliberately not done yet); un-skip when implemented.
  test.skip("SAFE: an upsert whose data is empty is refused, not applied as a no-op that bumps the version (API-03)", async () => {
    const before = fake.tables.expense.find((e) => e.id === MY_EXPENSE)!.version;
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: MY_EXPENSE, data: {}, idempotencyKey: key() }] });
    const status = res.status === 400 ? "refused" : (await res.json()).results[0].status;
    expect({ status, versionBumped: fake.tables.expense.find((e) => e.id === MY_EXPENSE)!.version !== before }).toEqual({ status: "refused", versionBumped: false });
  });

  // OPEN: WP4 (deliberately not done yet); un-skip when implemented.
  test.skip("SAFE: unknown keys in mutation data are refused rather than silently dropped (API-03 .strict)", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: MY_EXPENSE, data: { amount: 5, amountPaise: 500 }, idempotencyKey: key() }] });
    expect(res.status).toBe(400);
  });

  // OPEN: WP4 (deliberately not done yet); un-skip when implemented.
  test.skip("SAFE: an amount with more than 2 decimals is refused (MONEY-02)", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: MY_EXPENSE, data: { amount: 10.005 }, idempotencyKey: key() }] });
    expect(res.status).toBe(400);
  });

  // OPEN: WP4 (deliberately not done yet); un-skip when implemented.
  test.skip("SAFE: a garbage deletedAt string is refused by validation, not thrown inside the DB write", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "upsert", id: MY_EXPENSE, data: { deletedAt: "not-a-date" }, idempotencyKey: key() }] });
    expect(res.status).toBe(400);
  });

  // OPEN: WP3 (deliberately not done yet); un-skip when implemented.
  test.skip("SAFE: a salary beyond Decimal(14,2) is refused by validation", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "workspace_settings", operation: "upsert", data: { salary: 1e15 }, idempotencyKey: key() }] });
    expect(res.status).toBe(400);
  });

  test("SAFE: a delete with no id is refused (would match every row)", async () => {
    const res = await post({ workspaceId: WS_A, mutations: [{ table: "expenses", operation: "delete", data: {}, idempotencyKey: key() }] });
    expect(res.status).toBe(400);
  });

  test("SAFE: a body over 1 MB is refused before parsing", async () => {
    const big = "x".repeat(1_100_000);
    const res = await commit(new NextRequest("http://localhost/api/sync/commit", { method: "POST", headers: auth(), body: big }));
    expect(res.status).toBe(413);
  });

  test("SAFE: 101 mutations in one request are refused", async () => {
    const mutations = Array.from({ length: 101 }, () => ({ table: "expenses", operation: "delete", id: MY_EXPENSE, data: {}, idempotencyKey: key() }));
    const res = await post({ workspaceId: WS_A, mutations });
    expect(res.status).toBe(400);
  });

  test("SAFE: push subscribe refuses internal/metadata endpoints (SSRF)", async () => {
    for (const endpoint of ["http://169.254.169.254/latest/meta-data", "https://localhost/x", "https://fcm.googleapis.com.evil.example/x", "https://10.0.0.1/push"]) {
      const res = await subscribe(new NextRequest("http://localhost/api/push/subscribe", {
        method: "POST", headers: auth({ "content-type": "application/json" }),
        body: JSON.stringify({ workspaceId: WS_A, subscription: { endpoint, keys: { p256dh: "k", auth: "a" } } }),
      }));
      expect(res.status).toBe(400);
    }
  });
});
