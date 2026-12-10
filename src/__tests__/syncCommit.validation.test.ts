/// <reference types="jest" />
import { bridgeFindMany } from "./helpers/prismaBatchMocks";

/**
 * Sync Commit — hostile / malformed input handling.
 *
 * Prisma and the auth guards are mocked so these run hermetically; the point is
 * to prove malformed requests are rejected BEFORE they reach the database.
 */

const mockPrisma = {
  $queryRawUnsafe: jest.fn(async () => []),
  $executeRawUnsafe: jest.fn(async () => 0),
  expense: { upsert: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
  workspaceSettings: { upsert: jest.fn() },
  businessLedger: { upsert: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
  businessPayment: { upsert: jest.fn(), findUnique: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
};

jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
bridgeFindMany(mockPrisma as never, "11111111-1111-4111-8111-111111111111");
jest.mock("@/lib/server/guards", () => ({
  requireAuth: jest.fn(async () => ({ userId: "user-1", sessionId: "s", deviceId: "d", workspaceId: "ws" })),
  requireWorkspaceMember: jest.fn(async () => ({ role: "MEMBER" })),
  jsonError: (message: string, status: number) =>
    new Response(JSON.stringify({ error: message }), { status, headers: { "Content-Type": "application/json" } }),
  getClientIp: () => "127.0.0.1",
}));
jest.mock("@/lib/server/ensureSyncColumns", () => ({ ensureSyncColumns: jest.fn(async () => {}) }));
jest.mock("@/lib/server/rateLimit", () => ({ rateLimit: jest.fn(async () => ({ ok: true, retryAfter: 0 })) }));
jest.mock("@/lib/server/tokens", () => ({ hashIp: (ip: string) => `hashed-${ip}` }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/sync/commit/route";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const ID = "22222222-2222-4222-8222-222222222222";

function post(body: string | unknown): NextRequest {
  return new NextRequest("http://localhost/api/sync/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json", authorization: "Bearer x" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const commit = (mutation: Record<string, unknown>) => ({
  workspaceId: WORKSPACE,
  mutations: [{ idempotencyKey: "k-1", data: {}, ...mutation }],
});

beforeEach(() => jest.clearAllMocks());

describe("POST /api/sync/commit — destructive operations need a target", () => {
  test.each([
    ["expenses", "expense"],
    ["business_ledgers", "businessLedger"],
    ["business_payments", "businessPayment"],
  ])("%s delete without an id is rejected and never reaches updateMany", async (table, model) => {
    const res = await POST(post(commit({ table, operation: "delete" })));
    expect(res.status).toBe(400);
    expect((mockPrisma as unknown as Record<string, { updateMany: jest.Mock }>)[model].updateMany).not.toHaveBeenCalled();
  });

  test("delete with an id still soft-deletes only that row, scoped to the workspace", async () => {
    mockPrisma.expense.updateMany.mockResolvedValue({ count: 1 });
    const res = await POST(post(commit({ table: "expenses", operation: "delete", id: ID })));
    expect(res.status).toBe(200);
    expect(mockPrisma.expense.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ID, workspaceId: WORKSPACE } }),
    );
  });
});

describe("POST /api/sync/commit — malformed requests", () => {
  test("invalid JSON is a 400, not a crash", async () => {
    expect((await POST(post("{not json"))).status).toBe(400);
  });

  test("oversized bodies are rejected before parsing", async () => {
    const res = await POST(post(JSON.stringify({ pad: "x".repeat(2 * 1024 * 1024) })));
    expect(res.status).toBe(413);
  });

  test.each([
    ["null body", "null"],
    ["array body", "[]"],
    ["empty mutations", JSON.stringify({ workspaceId: WORKSPACE, mutations: [] })],
    ["101 mutations", JSON.stringify({
      workspaceId: WORKSPACE,
      mutations: Array.from({ length: 101 }, (_, i) => ({
        table: "expenses", operation: "delete", id: ID, data: {}, idempotencyKey: `k-${i}`,
      })),
    })],
    ["non-uuid workspace", JSON.stringify({ workspaceId: "../../etc", mutations: [] })],
    ["unknown table", JSON.stringify(commit({ table: "users", operation: "delete", id: ID }))],
    ["impossible date", JSON.stringify(commit({ table: "expenses", operation: "upsert", id: ID, data: { day: 31, month: 2, year: 2025 } }))],
    ["negative amount", JSON.stringify(commit({ table: "expenses", operation: "upsert", id: ID, data: { amount: -5 } }))],
    ["overflow amount", JSON.stringify(commit({ table: "expenses", operation: "upsert", id: ID, data: { amount: 1e15 } }))],
    ["string amount", JSON.stringify(commit({ table: "expenses", operation: "upsert", id: ID, data: { amount: "5" } }))],
    ["huge category", JSON.stringify(commit({ table: "expenses", operation: "upsert", id: ID, data: { category: "x".repeat(61) } }))],
    ["prototype pollution key", '{"workspaceId":"' + WORKSPACE + '","__proto__":{"admin":true},"mutations":[]}'],
  ])("%s is rejected with 400 and touches nothing", async (_name, body) => {
    const res = await POST(post(body));
    expect(res.status).toBe(400);
    expect(mockPrisma.expense.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.expense.updateMany).not.toHaveBeenCalled();
  });
});
