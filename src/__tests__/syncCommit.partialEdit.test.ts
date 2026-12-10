/// <reference types="jest" />
import { bridgeFindMany } from "./helpers/prismaBatchMocks";

/**
 * Settling a ledger sends one field: { status: "completed" }. Prisma checks
 * an upsert's `create` half even when the row exists, so that edit failed
 * on the missing name and amount ("Failed to process mutation") — every
 * settle, call-off and partial edit on the Work page. An edit to a record
 * that exists is now an update of only what changed.
 */

// ── Mocks (must load BEFORE importing the route handler) ──────────────────

const mockPrisma = {
  $queryRawUnsafe: jest.fn(),
  $executeRawUnsafe: jest.fn(),
  expense: {
    upsert: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  },
  workspaceSettings: { upsert: jest.fn() },
  businessLedger: {
    upsert: jest.fn(),
    update: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
  businessPayment: {
    upsert: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
};

jest.mock("@/lib/server/prisma", () => ({
  prisma: mockPrisma,
}));
bridgeFindMany(mockPrisma as never, "11111111-1111-4111-8111-111111111111");

jest.mock("@/lib/server/guards", () => ({
  requireAuth: jest.fn(async () => ({
    userId: "user-1",
    sessionId: "sess-1",
    deviceId: "dev-1",
    workspaceId: "ws-1",
  })),
  requireWorkspaceMember: jest.fn(async () => ({ role: "owner" })),
  jsonError: (message: string, status: number) =>
    // Inline NextResponse to avoid pulling next/server for a trivial object.
    new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  getClientIp: () => "127.0.0.1",
}));

jest.mock("@/lib/server/ensureSyncColumns", () => ({
  ensureSyncColumns: jest.fn(async () => {}),
}));

jest.mock("@/lib/server/rateLimit", () => ({
  rateLimit: jest.fn(async () => ({ ok: true, retryAfter: 0 })),
}));

jest.mock("@/lib/server/tokens", () => ({
  hashIp: (ip: string) => `hashed-${ip}`,
}));

// The route imports from next/server which requires the runtime; jest's
// node testEnvironment already supplies fetch/Request/Response globals in
// modern Node, so we just need to import the handler after mocks are set up.
import { NextRequest } from "next/server";
import { POST } from "@/app/api/sync/commit/route";


const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const ID = "33333333-3333-4333-8333-333333333333";

function commit(table: string, data: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/sync/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json", authorization: "Bearer x" },
    body: JSON.stringify({ workspaceId: WORKSPACE, mutations: [{ table, operation: "upsert", id: ID, data, idempotencyKey: `k-${table}` }] }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
  mockPrisma.$executeRawUnsafe.mockResolvedValue(0);
});

const status = async (res: Response) => ((await res.json()) as { results: { status: string; error?: string }[] }).results[0];

describe("an edit to something that exists updates only what changed", () => {
  test("settling a ledger", async () => {
    mockPrisma.businessLedger.findUnique.mockResolvedValue({ workspaceId: WORKSPACE });
    mockPrisma.businessLedger.update.mockResolvedValue({ id: ID });
    expect((await status(await POST(commit("business_ledgers", { status: "completed" })))).status).toBe("applied");
    expect(mockPrisma.businessLedger.upsert).not.toHaveBeenCalled();
    const arg = mockPrisma.businessLedger.update.mock.calls[0][0];
    expect(arg.data.status).toBe("completed");
    expect(arg.data.name).toBeUndefined();
  });

  test("clearing a ledger's due date with null", async () => {
    mockPrisma.businessLedger.findUnique.mockResolvedValue({ workspaceId: WORKSPACE });
    mockPrisma.businessLedger.update.mockResolvedValue({ id: ID });
    await POST(commit("business_ledgers", { dueDate: null }));
    expect(mockPrisma.businessLedger.update.mock.calls[0][0].data.dueDate).toBeNull();
  });

  test("changing one field of a payment", async () => {
    mockPrisma.businessPayment.findUnique.mockResolvedValue({ id: ID, workspaceId: WORKSPACE });
    mockPrisma.businessPayment.update.mockResolvedValue({ id: ID });
    expect((await status(await POST(commit("business_payments", { amount: 900 })))).status).toBe("applied");
    expect(mockPrisma.businessPayment.upsert).not.toHaveBeenCalled();
  });

  test("changing one field of an expense", async () => {
    mockPrisma.expense.findUnique.mockResolvedValue({ workspaceId: WORKSPACE });
    mockPrisma.expense.update.mockResolvedValue({ id: ID });
    expect((await status(await POST(commit("expenses", { remark: "Chai" })))).status).toBe("applied");
    expect(mockPrisma.expense.upsert).not.toHaveBeenCalled();
  });
});

describe("a partial edit to something the server never had is refused plainly", () => {
  test("ledger", async () => {
    mockPrisma.businessLedger.findUnique.mockResolvedValue(null);
    const r = await status(await POST(commit("business_ledgers", { status: "completed" })));
    expect(r).toMatchObject({ status: "error", error: "Ledger not found" });
    expect(mockPrisma.businessLedger.create).not.toHaveBeenCalled();
  });
  test("a complete new ledger is created", async () => {
    mockPrisma.businessLedger.findUnique.mockResolvedValue(null);
    mockPrisma.businessLedger.create.mockResolvedValue({ id: ID });
    const r = await status(await POST(commit("business_ledgers", { name: "Tareya & Co", expectedAmount: 100000 })));
    expect(r.status).toBe("applied");
  });
});

describe("the upload reads what exists once per table, not once per change", () => {
  test("a batch of edits makes one lookup per table", async () => {
    mockPrisma.expense.findUnique.mockResolvedValue({ workspaceId: WORKSPACE });
    mockPrisma.expense.update.mockResolvedValue({ id: ID });
    const many = (mockPrisma.expense as unknown as { findMany: jest.Mock }).findMany;
    many.mockClear();
    const mutations = Array.from({ length: 20 }, (_, i) => ({
      table: "expenses",
      operation: "upsert",
      id: ID,
      idempotencyKey: `batch-${i}`,
      data: { amount: 100 + i },
    }));
    const res = await POST(
      new NextRequest("http://localhost/api/sync/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json", authorization: "Bearer x" },
        body: JSON.stringify({ workspaceId: WORKSPACE, mutations }),
      }),
    );
    const body = (await res.json()) as { results: { status: string }[] };
    expect(body.results.every((r) => r.status === "applied")).toBe(true);
    expect(many).toHaveBeenCalledTimes(1);
    expect(mockPrisma.expense.findUnique).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: ID }, select: expect.anything() }));
  });
});
