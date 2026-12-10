import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireAuth, requireWorkspaceMember, jsonError , getClientIp} from "@/lib/server/guards";
import { syncCommitSchema } from "@/lib/validators";
import { ensureSyncColumns } from "@/lib/server/ensureSyncColumns";
import { rateLimit } from "@/lib/server/rateLimit";
import { hashIp } from "@/lib/server/tokens";
import { audit } from "@/lib/server/audit";
import type { Prisma } from "@prisma/client";

type Json = Prisma.InputJsonValue;

/** 100 mutations plus a full settings payload fit comfortably in 1 MB. */
const MAX_COMMIT_BODY_BYTES = 1_000_000;

/** Map a sync mutation table to its audit-log entity type. */
const CONFLICT_ENTITY_TYPE: Record<string, string> = {
  expenses: "expense",
  business_ledgers: "ledger",
  business_payments: "payment",
};

/**
 * Emit a `conflict.resolve.money` audit row when a mutation resolves a
 * money-field conflict. Captures entity type, id, and the chosen side only —
 * never any monetary value (R-8). Best-effort: an audit failure never fails the
 * mutation that was already applied.
 */
async function auditConflictResolution(
  conflict: { field: string; choice: "mine" | "theirs" } | undefined,
  table: string,
  entityId: string,
  userId: string,
  ipHash: string,
): Promise<void> {
  if (!conflict) return;
  try {
    await audit({
      userId,
      entityType: CONFLICT_ENTITY_TYPE[table] ?? table,
      entityId,
      action: "conflict.resolve.money",
      meta: { field: conflict.field, choice: conflict.choice },
      ipHash,
    });
  } catch (err) {
    console.error("[sync/commit] Failed to write conflict.resolve.money audit:", err);
  }
}

/**
 * POST /api/sync/commit
 *
 * Batch upsert/delete mutations for a workspace. Each mutation carries
 * an idempotencyKey to prevent duplicate processing.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);

  const ip = getClientIp(req);
  const ipHash = hashIp(ip);
  const rl = await rateLimit(`sync-commit:${ipHash}:${auth.userId}`, 60, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }

  // Reject oversized bodies before buffering/parsing them.
  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_COMMIT_BODY_BYTES) return jsonError("Request too large", 413);
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return jsonError("Invalid body", 400);
  }
  if (raw.length > MAX_COMMIT_BODY_BYTES) return jsonError("Request too large", 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("Invalid JSON", 400);
  }

  const parsed = syncCommitSchema.safeParse(body);
  if (!parsed.success) {
    console.error("[sync/commit] Validation failed:", JSON.stringify(parsed.error.flatten()));
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { workspaceId, mutations } = parsed.data;
  console.log(`[sync/commit] Processing ${mutations.length} mutations for workspace=${workspaceId.slice(0,8)}…`);

  // Enforce membership
  const member = await requireWorkspaceMember(auth.userId, workspaceId);
  if (!member) return jsonError("Not a member of this workspace", 403);

  // Ensure all required columns exist (idempotent, runs once per cold start)
  await ensureSyncColumns();

  // Check which idempotency keys have already been processed. If a key is
  // already present we return its original entity_id so the caller sees the
  // same response body on every replay (guaranteed-once contract, Sprint 2.2).
  const allKeys = mutations.map((m) => m.idempotencyKey);
  const processedKeys = new Map<string, string | null>();
  try {
    const rows = await prisma.$queryRawUnsafe<{ idempotency_key: string; entity_id: string | null }[]>(
      `SELECT idempotency_key, entity_id FROM processed_idempotency_keys
       WHERE workspace_id = $1::uuid AND idempotency_key = ANY($2::varchar[])`,
      workspaceId,
      allKeys,
    );
    for (const r of rows) processedKeys.set(r.idempotency_key, r.entity_id);
  } catch {
    // Table may not exist yet on first deploy — proceed without dedup
  }

  const results: { idempotencyKey: string; status: "applied" | "skipped" | "error"; id?: string; error?: string }[] = [];

  // Read once, up front, what the batch will ask about — whether each
  // expense, ledger and payment already exists, and whose it is — instead
  // of one lookup per change inside the loop (a 100-change batch was ~100
  // extra round trips to the database). The maps are kept current as the
  // loop writes, so a later change in the same batch sees an earlier one:
  // a ledger created and then paid into, an expense created then edited.
  const fresh = mutations.filter((m) => !processedKeys.has(m.idempotencyKey) && m.operation === "upsert");
  const idOf = (m: (typeof mutations)[number]) => (m.id ?? (m.data as Record<string, unknown> | undefined)?.id) as string | undefined;
  const ids = (table: string) => [...new Set(fresh.filter((m) => m.table === table).map(idOf).filter((v): v is string => !!v))];
  const ledgerIdsAskedFor = [
    ...ids("business_ledgers"),
    ...fresh
      .filter((m) => m.table === "business_payments")
      .map((m) => (m.data as Record<string, unknown> | undefined)?.ledgerId)
      .filter((v): v is string => typeof v === "string"),
  ];
  const expenseIds = ids("expenses");
  const paymentIds = ids("business_payments");
  const uniqueLedgerIds = [...new Set(ledgerIdsAskedFor)];
  const [knownExpenses, knownLedgers, knownPayments] = await Promise.all([
    expenseIds.length ? prisma.expense.findMany({ where: { id: { in: expenseIds } }, select: { id: true, workspaceId: true } }) : [],
    uniqueLedgerIds.length
      ? prisma.businessLedger.findMany({ where: { id: { in: uniqueLedgerIds } }, select: { id: true, workspaceId: true, deletedAt: true } })
      : [],
    paymentIds.length ? prisma.businessPayment.findMany({ where: { id: { in: paymentIds } }, select: { id: true, workspaceId: true } }) : [],
  ]);
  const expenseOwner = new Map<string, string>(knownExpenses.map((e) => [e.id, e.workspaceId]));
  const ledgerRow = new Map<string, { workspaceId: string; deletedAt: Date | null }>(
    knownLedgers.map((l) => [l.id, { workspaceId: l.workspaceId, deletedAt: l.deletedAt }]),
  );
  const paymentOwner = new Map<string, string>(knownPayments.map((p) => [p.id, p.workspaceId]));
  /** The ledger, if it exists in THIS workspace — what findFirst({ id, workspaceId }) returned. */
  const ledgerInWorkspace = (id: string) => {
    const l = ledgerRow.get(id);
    return l && l.workspaceId === workspaceId ? { id, deletedAt: l.deletedAt } : null;
  };

  for (const mutation of mutations) {
    // Replay of a previously-applied mutation — return the ORIGINAL entity id
    // so the response body is byte-for-byte identical to the first response.
    // Guaranteed-once semantics (Sprint 2.2 / T-2.2.3).
    if (processedKeys.has(mutation.idempotencyKey)) {
      const originalId = processedKeys.get(mutation.idempotencyKey) ?? undefined;
      results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: originalId });
      continue;
    }

    try {
      if (mutation.table === "expenses") {
        if (mutation.operation === "upsert") {
          const data = mutation.data as Record<string, unknown>;
          const expenseId = (mutation.id ?? data.id) as string | undefined;
          if (!expenseId) {
            results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Missing expense id" });
            continue;
          }
          // Verify ownership: if expense exists, it must belong to this workspace
          const owner = expenseOwner.get(expenseId);
          const existingExpense = owner ? { workspaceId: owner } : null;
          if (existingExpense && existingExpense.workspaceId !== workspaceId) {
            results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Access denied" });
            continue;
          }
          // An edit sends only what changed. Prisma checks an upsert's
          // `create` half even when the row exists, so a partial edit through
          // upsert failed on the missing required fields. Update what exists;
          // create only what is new, and only from a complete record.
          let record: { id: string };
          if (existingExpense) {
            record = await prisma.expense.update({
              where: { id: expenseId },
              data: {
                category: data.category as string | undefined,
                amount: data.amount as number | undefined,
                currency: data.currency !== undefined ? (data.currency as string | null) : undefined,
                day: data.day as number | undefined,
                month: data.month as number | undefined,
                year: data.year as number | undefined,
                remark: data.remark !== undefined ? (data.remark as string | null) : undefined,
                isRecurring: data.isRecurring as boolean | undefined,
                recurringId: data.recurringId !== undefined ? (data.recurringId as string | null) : undefined,
                deletedAt: data.deletedAt ? new Date(data.deletedAt as string) : undefined,
                version: { increment: 1 },
              },
              select: { id: true },
            });
          } else {
            const missing = ["category", "amount", "day", "month", "year"].filter((k) => data[k] === undefined || data[k] === null);
            if (missing.length) {
              results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Expense not found" });
              continue;
            }
            record = await prisma.expense.create({
              data: {
                id: expenseId,
                workspaceId,
                category: data.category as string,
                amount: data.amount as number,
                currency: (data.currency as string) ?? null,
                day: data.day as number,
                month: data.month as number,
                year: data.year as number,
                remark: (data.remark as string) ?? null,
                isRecurring: (data.isRecurring as boolean) ?? false,
                recurringId: (data.recurringId as string) ?? null,
                version: 1,
              },
              select: { id: true },
            });
            expenseOwner.set(record.id, workspaceId);
          }
          results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: record.id });
          await auditConflictResolution(mutation.conflict, mutation.table, record.id, auth.userId, ipHash);
        } else {
          // Soft delete — use updateMany to avoid P2025 if record doesn't exist
          await prisma.expense.updateMany({
            where: { id: mutation.id!, workspaceId },
            data: { deletedAt: new Date() },
          });
          results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: mutation.id! });
        }
      } else if (mutation.table === "workspace_settings") {
        const data = mutation.data as Record<string, unknown>;
        await prisma.workspaceSettings.upsert({
          where: { workspaceId },
          create: {
            workspaceId,
            salary: (data.salary as number) ?? 0,
            currency: (data.currency as string) ?? "INR",
            categories: data.categories ?? [],
            customCategories: data.customCategories ?? [],
            hiddenDefaults: data.hiddenDefaults ?? [],
            categoryBudgets: data.categoryBudgets ?? {},
            recurringExpenses: data.recurringExpenses ?? [],
            savedFilters: data.savedFilters ?? [],
            goals: data.goals ?? [],
            rolloverEnabled: (data.rolloverEnabled as boolean) ?? false,
            rolloverHistory: data.rolloverHistory ?? {},
            monthlyBudgets: data.monthlyBudgets ?? {},
            businessMode: (data.businessMode as boolean) ?? false,
            revenueExpectations: data.revenueExpectations ?? [],
            businessTags: data.businessTags ?? [],
            multiCurrencyEnabled: (data.multiCurrencyEnabled as boolean) ?? false,
            dashboardLayout: data.dashboardLayout ?? undefined,
            dismissedRecurringSuggestions: data.dismissedRecurringSuggestions ?? [],
            autoRules: data.autoRules ?? [],
            achievements: data.achievements ?? [],
            activeChallenges: data.activeChallenges ?? [],
            accentColor: (data.accentColor as string) ?? undefined,
            notificationPrefs: data.notificationPrefs ?? undefined,
            version: 1,
          },
          update: {
            ...(data.salary !== undefined && { salary: data.salary as number }),
            ...(data.currency !== undefined && { currency: data.currency as string }),
            ...(data.categories !== undefined && { categories: data.categories as Json }),
            ...(data.customCategories !== undefined && { customCategories: data.customCategories as Json }),
            ...(data.hiddenDefaults !== undefined && { hiddenDefaults: data.hiddenDefaults as Json }),
            ...(data.categoryBudgets !== undefined && { categoryBudgets: data.categoryBudgets as Json }),
            ...(data.recurringExpenses !== undefined && { recurringExpenses: data.recurringExpenses as Json }),
            ...(data.savedFilters !== undefined && { savedFilters: data.savedFilters as Json }),
            ...(data.goals !== undefined && { goals: data.goals as Json }),
            ...(data.rolloverEnabled !== undefined && { rolloverEnabled: data.rolloverEnabled as boolean }),
            ...(data.rolloverHistory !== undefined && { rolloverHistory: data.rolloverHistory as Json }),
            ...(data.monthlyBudgets !== undefined && { monthlyBudgets: data.monthlyBudgets as Json }),
            ...(data.businessMode !== undefined && { businessMode: data.businessMode as boolean }),
            ...(data.revenueExpectations !== undefined && { revenueExpectations: data.revenueExpectations as Json }),
            ...(data.businessTags !== undefined && { businessTags: data.businessTags as Json }),
            ...(data.multiCurrencyEnabled !== undefined && { multiCurrencyEnabled: data.multiCurrencyEnabled as boolean }),
            ...(data.dashboardLayout !== undefined && { dashboardLayout: data.dashboardLayout as Json }),
            ...(data.dismissedRecurringSuggestions !== undefined && { dismissedRecurringSuggestions: data.dismissedRecurringSuggestions as Json }),
            ...(data.autoRules !== undefined && { autoRules: data.autoRules as Json }),
            ...(data.achievements !== undefined && { achievements: data.achievements as Json }),
            ...(data.activeChallenges !== undefined && { activeChallenges: data.activeChallenges as Json }),
            ...(data.accentColor !== undefined && { accentColor: data.accentColor as string }),
            ...(data.notificationPrefs !== undefined && { notificationPrefs: data.notificationPrefs as Json }),
            version: { increment: 1 },
          } as Prisma.WorkspaceSettingsUpdateInput,
        });
        results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: workspaceId });
      } else if (mutation.table === "business_ledgers") {
        if (mutation.operation === "upsert") {
          const data = mutation.data as Record<string, unknown>;
          const ledgerId = (mutation.id ?? data.id) as string | undefined;
          let record: { id: string };
          if (ledgerId) {
            // Verify ownership: if ledger exists, it must belong to this workspace
            const existingLedger = ledgerRow.get(ledgerId) ?? null;
            if (existingLedger && existingLedger.workspaceId !== workspaceId) {
              results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Access denied" });
              continue;
            }
            if (existingLedger) {
              // Settling, calling off, editing: only what changed is sent.
              record = await prisma.businessLedger.update({
                where: { id: ledgerId },
                data: {
                  name: data.name as string | undefined,
                  expectedAmount: data.expectedAmount as number | undefined,
                  currency: data.currency as string | undefined,
                  status: data.status as string | undefined,
                  // null clears the due date; absent leaves it alone.
                  dueDate: data.dueDate === null ? null : data.dueDate ? new Date(data.dueDate as string) : undefined,
                  tags: data.tags ?? undefined,
                  notes: data.notes as string | undefined,
                  deletedAt: data.deletedAt ? new Date(data.deletedAt as string) : undefined,
                  version: { increment: 1 },
                },
                select: { id: true },
              });
              if (data.deletedAt) ledgerRow.set(ledgerId, { workspaceId, deletedAt: new Date(data.deletedAt as string) });
            } else {
              if (typeof data.name !== "string" || typeof data.expectedAmount !== "number") {
                results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Ledger not found" });
                continue;
              }
              record = await prisma.businessLedger.create({
                data: {
                  id: ledgerId,
                  workspaceId,
                  name: data.name,
                  expectedAmount: data.expectedAmount,
                  currency: (data.currency as string) ?? "INR",
                  status: (data.status as string) ?? "active",
                  dueDate: data.dueDate ? new Date(data.dueDate as string) : null,
                  tags: data.tags ?? [],
                  notes: (data.notes as string) ?? "",
                  version: 1,
                },
                select: { id: true },
              });
              ledgerRow.set(record.id, { workspaceId, deletedAt: null });
            }
          } else {
            // New record — use create
            record = await prisma.businessLedger.create({
              data: {
                workspaceId,
                name: data.name as string,
                expectedAmount: data.expectedAmount as number,
                currency: (data.currency as string) ?? "INR",
                status: (data.status as string) ?? "active",
                dueDate: data.dueDate ? new Date(data.dueDate as string) : null,
                tags: data.tags ?? [],
                notes: (data.notes as string) ?? "",
                version: 1,
              },
            });
            ledgerRow.set(record.id, { workspaceId, deletedAt: null });
          }
          results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: record.id });
          await auditConflictResolution(mutation.conflict, mutation.table, record.id, auth.userId, ipHash);
        } else {
          await prisma.businessLedger.updateMany({
            where: { id: mutation.id!, workspaceId },
            data: { deletedAt: new Date() },
          });
          // A payment later in this batch must see its ledger as gone.
          const l = ledgerRow.get(mutation.id!);
          if (l && l.workspaceId === workspaceId) ledgerRow.set(mutation.id!, { ...l, deletedAt: new Date() });
          results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: mutation.id! });
        }
      } else if (mutation.table === "business_payments") {
        if (mutation.operation === "upsert") {
          const data = mutation.data as Record<string, unknown>;
          const paymentId = (mutation.id ?? data.id) as string | undefined;
          let record: { id: string };
          if (paymentId) {
            // Validate ledger belongs to this workspace (for new records)
            const payOwner = paymentOwner.get(paymentId);
            const existingPayment = payOwner ? { id: paymentId, workspaceId: payOwner } : null;
            if (existingPayment && existingPayment.workspaceId !== workspaceId) {
              results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Access denied" });
              continue;
            }
            if (!existingPayment && data.ledgerId) {
              const ledger = ledgerInWorkspace(data.ledgerId as string);
              if (!ledger) {
                results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Ledger not found in workspace" });
                continue;
              }
              // Its ledger was deleted (here or on another phone) before this
              // payment arrived: there is nothing to save it into, and nothing
              // the user could do about it — done, not an error.
              if (ledger.deletedAt) {
                results.push({ idempotencyKey: mutation.idempotencyKey, status: "skipped", id: paymentId });
                continue;
              }
            }
            if (existingPayment) {
              record = await prisma.businessPayment.update({
                where: { id: paymentId },
                data: {
                  amount: data.amount as number | undefined,
                  date: data.date ? new Date(data.date as string) : undefined,
                  method: data.method !== undefined ? (data.method as string | null) : undefined,
                  reference: data.reference !== undefined ? (data.reference as string | null) : undefined,
                  notes: data.notes !== undefined ? (data.notes as string | null) : undefined,
                  deletedAt: data.deletedAt ? new Date(data.deletedAt as string) : undefined,
                  version: { increment: 1 },
                },
                select: { id: true },
              });
            } else {
              if (typeof data.ledgerId !== "string" || typeof data.amount !== "number" || typeof data.date !== "string") {
                results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Payment not found" });
                continue;
              }
              record = await prisma.businessPayment.create({
                data: {
                  id: paymentId,
                  workspaceId,
                  ledgerId: data.ledgerId,
                  amount: data.amount,
                  date: new Date(data.date),
                  method: (data.method as string) ?? null,
                  reference: (data.reference as string) ?? null,
                  notes: (data.notes as string) ?? null,
                  version: 1,
                },
                select: { id: true },
              });
              paymentOwner.set(record.id, workspaceId);
            }
          } else {
            // Validate ledger belongs to this workspace
            const ledger = ledgerInWorkspace(data.ledgerId as string);
            if (!ledger) {
              results.push({ idempotencyKey: mutation.idempotencyKey, status: "error", error: "Ledger not found in workspace" });
              continue;
            }
            if (ledger.deletedAt) {
              results.push({ idempotencyKey: mutation.idempotencyKey, status: "skipped" });
              continue;
            }
            record = await prisma.businessPayment.create({
              data: {
                workspaceId,
                ledgerId: data.ledgerId as string,
                amount: data.amount as number,
                date: new Date(data.date as string),
                method: (data.method as string) ?? null,
                reference: (data.reference as string) ?? null,
                notes: (data.notes as string) ?? null,
                version: 1,
              },
            });
          }
          results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: record.id });
          await auditConflictResolution(mutation.conflict, mutation.table, record.id, auth.userId, ipHash);
        } else {
          await prisma.businessPayment.updateMany({
            where: { id: mutation.id!, workspaceId },
            data: { deletedAt: new Date() },
          });
          results.push({ idempotencyKey: mutation.idempotencyKey, status: "applied", id: mutation.id! });
        }
      }
    } catch (err) {
      console.error(`[sync/commit] Error processing mutation ${mutation.table}:${mutation.operation}:`, err);
      results.push({
        idempotencyKey: mutation.idempotencyKey,
        status: "error",
        error: "Failed to process mutation",
      });
    }
  }

  // Record successfully processed idempotency keys along with the entity id
  // they produced. On replay we return the same entity id → identical body.
  // We only insert keys applied on THIS request — replayed keys already
  // exist in the ledger (ON CONFLICT DO NOTHING would be a no-op but the
  // extra round trip is wasteful and pollutes observability).
  const appliedRecords = results
    .filter((r) => r.status === "applied" && !processedKeys.has(r.idempotencyKey))
    .map((r) => ({ key: r.idempotencyKey, entityId: r.id ?? null }));
  if (appliedRecords.length > 0) {
    try {
      await prisma.$executeRawUnsafe(
        `INSERT INTO processed_idempotency_keys (workspace_id, idempotency_key, entity_id)
         SELECT $1::uuid, key, entity_id
         FROM unnest($2::varchar[], $3::varchar[]) AS t(key, entity_id)
         ON CONFLICT DO NOTHING`,
        workspaceId,
        appliedRecords.map((r) => r.key),
        appliedRecords.map((r) => r.entityId),
      );
    } catch {
      // Non-fatal — dedup is best-effort
    }
  }

  console.log(`[sync/commit] Results:`, results.map(r => `${r.status}${r.error ? ':'+r.error : ''}`).join(', '));
  return NextResponse.json({ results });
}
