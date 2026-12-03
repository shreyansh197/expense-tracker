import { db } from "@/lib/db";
import { enqueueMutation, makeIdempotencyKey, prepareMutation, trySyncPush } from "@/lib/syncEngine";

/** Retries after a concurrent change before giving up (the merge is retried, never half-applied). */
const MAX_ATTEMPTS = 3;

/**
 * Move every live expense from one category to another and queue each change
 * for sync, so other devices see the merge. Writing to IndexedDB alone would
 * leave every other device with the old category.
 * Returns the number of expenses reassigned.
 */
export async function reassignExpenseCategory(
  workspaceId: string,
  fromCategory: string,
  toCategory: string,
): Promise<number> {
  if (fromCategory === toCategory) return 0;

  const liveRows = () => db.expenses
    .where("workspaceId").equals(workspaceId)
    .filter((e) => e.category === fromCategory && !e.deletedAt);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Encrypt every queue entry up front: awaiting WebCrypto inside the transaction deadlocks it.
    const ids = (await liveRows().primaryKeys()) as string[];
    const prepared = new Map(await Promise.all(ids.map(async (id) => [id, await prepareMutation({
      table: "expenses" as const,
      operation: "upsert" as const,
      id,
      data: { category: toCategory },
      idempotencyKey: makeIdempotencyKey(),
    })] as const)));

    const count = await db.transaction("rw", db.expenses, db.mutations, db.calcCache, async () => {
      const rows = await liveRows().toArray();
      if (rows.length === 0) return 0;
      // An expense appeared since the pre-read; it has no queue entry yet, so start over.
      if (rows.some((e) => !prepared.has(e.id))) return null;

      const now = Date.now();
      await db.expenses.bulkPut(rows.map((e) => ({ ...e, category: toCategory, updatedAt: now })));

      for (const e of rows) await enqueueMutation(prepared.get(e.id)!, workspaceId);

      const months = new Set(rows.map((e) => `${workspaceId}-${e.month}-${e.year}`));
      await db.calcCache.bulkDelete([...months]);
      return rows.length;
    });

    if (count === null) continue;
    if (count > 0) trySyncPush(workspaceId, true);
    return count;
  }
  throw new Error("Expenses kept changing during the merge. Please try again.");
}
