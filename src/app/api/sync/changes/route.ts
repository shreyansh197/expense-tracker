import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireAuth, requireWorkspaceMember, jsonError , getClientIp} from "@/lib/server/guards";
import { ensureSyncColumns } from "@/lib/server/ensureSyncColumns";
import { rateLimit } from "@/lib/server/rateLimit";
import { hashIp } from "@/lib/server/tokens";
import { syncChangesSchema } from "@/lib/validators";
import {
  computeCursor,
  EXPENSE_PAGE_SIZE,
  LEDGER_PAGE_SIZE,
  PAYMENT_PAGE_SIZE,
} from "@/lib/server/syncCursor";

/**
 * GET /api/sync/changes?workspaceId=...&since=ISO8601
 *
 * Returns all rows changed after `since` for each domain table,
 * scoped to workspaceId. Returns soft-deleted rows too (so clients
 * can remove them locally).
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth) return jsonError("Unauthorized", 401);

    const ip = getClientIp(req);
    const rl = await rateLimit(`sync-changes:${hashIp(ip)}:${auth.userId}`, 120, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many requests. Try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
      );
    }

    const query = syncChangesSchema.safeParse({
      workspaceId: req.nextUrl.searchParams.get("workspaceId") ?? auth.workspaceId,
      since: req.nextUrl.searchParams.get("since") ?? undefined,
    });
    if (!query.success) return jsonError("Invalid workspaceId or since", 400);
    const { workspaceId } = query.data;
    const since = query.data.since ? new Date(query.data.since) : new Date(0);

    // Verify membership
    const member = await requireWorkspaceMember(auth.userId, workspaceId);
    if (!member) return jsonError("Not a member of this workspace", 403);

    // Ensure all required columns exist (idempotent, runs once per cold start)
    await ensureSyncColumns();

    // Fetch changed rows across all domain tables in parallel
    const [expenses, settings, ledgers, payments] = await Promise.all([
      prisma.expense.findMany({
        where: { workspaceId, updatedAt: { gt: since } },
        orderBy: { updatedAt: "asc" },
        take: EXPENSE_PAGE_SIZE,
      }),
      prisma.workspaceSettings.findFirst({
        where: { workspaceId, updatedAt: { gt: since } },
      }),
      prisma.businessLedger.findMany({
        where: { workspaceId, updatedAt: { gt: since } },
        orderBy: { updatedAt: "asc" },
        take: LEDGER_PAGE_SIZE,
      }),
      prisma.businessPayment.findMany({
        where: { workspaceId, updatedAt: { gt: since } },
        orderBy: { updatedAt: "asc" },
        take: PAYMENT_PAGE_SIZE,
      }),
    ]);

    const { cursor, hasMore } = computeCursor(since, [
      { rows: expenses, pageSize: EXPENSE_PAGE_SIZE },
      { rows: ledgers, pageSize: LEDGER_PAGE_SIZE },
      { rows: payments, pageSize: PAYMENT_PAGE_SIZE },
      { rows: settings ? [settings] : [], pageSize: Infinity },
    ]);

    console.log(`[sync/changes] workspace=${workspaceId.slice(0,8)}… since=${since.toISOString()} → ${expenses.length} expenses, ${settings ? 1 : 0} settings, ${ledgers.length} ledgers, ${payments.length} payments`);

    return NextResponse.json({
      cursor,
      hasMore,
      changes: {
        expenses: expenses.map(serializeExpense),
        settings: settings ? serializeSettings(settings) : null,
        businessLedgers: ledgers.map(serializeLedger),
        businessPayments: payments.map(serializePayment),
      },
    });
  } catch (err) {
    console.error("[sync/changes] UNHANDLED ERROR:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Serializers — convert Decimal to number, BigInt to string, etc.

function serializeExpense(e: Record<string, unknown>) {
  return {
    ...e,
    amount: Number(e.amount),
    createdAt: (e.createdAt as Date).toISOString(),
    updatedAt: (e.updatedAt as Date).toISOString(),
    deletedAt: e.deletedAt ? (e.deletedAt as Date).toISOString() : null,
  };
}

function serializeSettings(s: Record<string, unknown>) {
  return {
    ...s,
    salary: Number(s.salary),
    updatedAt: (s.updatedAt as Date).toISOString(),
  };
}

function serializeLedger(l: Record<string, unknown>) {
  return {
    ...l,
    expectedAmount: Number(l.expectedAmount),
    createdAt: (l.createdAt as Date).toISOString(),
    updatedAt: (l.updatedAt as Date).toISOString(),
    deletedAt: l.deletedAt ? (l.deletedAt as Date).toISOString() : null,
    dueDate: l.dueDate ? (l.dueDate as Date).toISOString() : null,
  };
}

function serializePayment(p: Record<string, unknown>) {
  return {
    ...p,
    amount: Number(p.amount),
    date: (p.date as Date).toISOString(),
    createdAt: (p.createdAt as Date).toISOString(),
    updatedAt: (p.updatedAt as Date).toISOString(),
    deletedAt: p.deletedAt ? (p.deletedAt as Date).toISOString() : null,
  };
}
