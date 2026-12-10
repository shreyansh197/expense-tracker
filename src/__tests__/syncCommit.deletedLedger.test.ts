/// <reference types="jest" />
import { bridgeFindMany } from "./helpers/prismaBatchMocks";

/**
 * A payment that reaches the server after its ledger was deleted — here or
 * on another phone — has nowhere to go and nothing the user can do about
 * it. The server says "skipped" (done), not "error", so it never counts as
 * a refusal and never puts a banner in front of anyone.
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
const LEDGER = "33333333-3333-4333-8333-333333333333";
const PAYMENT = "44444444-4444-4444-8444-444444444444";

function commit(id: string | undefined) {
  return new NextRequest("http://localhost/api/sync/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json", authorization: "Bearer x" },
    body: JSON.stringify({
      workspaceId: WORKSPACE,
      mutations: [
        {
          table: "business_payments",
          operation: "upsert",
          ...(id ? { id } : {}),
          data: { ledgerId: LEDGER, amount: 500, date: "2026-12-09" },
          idempotencyKey: "pay-key-1",
        },
      ],
    }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
  mockPrisma.$executeRawUnsafe.mockResolvedValue(0);
  mockPrisma.businessPayment.findUnique.mockResolvedValue(null);
});

describe("payments for a deleted ledger", () => {
  test.each([["with an id", PAYMENT], ["without an id", undefined]])("%s: skipped, not refused", async (_label, id) => {
    mockPrisma.businessLedger.findFirst.mockResolvedValue({ id: LEDGER, deletedAt: new Date() });
    const res = await POST(commit(id));
    const body = (await res.json()) as { results: { status: string }[] };
    expect(body.results[0].status).toBe("skipped");
    expect(mockPrisma.businessPayment.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.businessPayment.create).not.toHaveBeenCalled();
  });

  test("a ledger that never existed in this workspace is still refused", async () => {
    mockPrisma.businessLedger.findFirst.mockResolvedValue(null);
    const res = await POST(commit(PAYMENT));
    const body = (await res.json()) as { results: { status: string; error?: string }[] };
    expect(body.results[0].status).toBe("error");
    expect(body.results[0].error).toBe("Ledger not found in workspace");
  });
});
