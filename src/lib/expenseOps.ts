import Dexie from "dexie";
import { db } from "@/lib/db";
import { enqueueMutation, makeIdempotencyKey, trySyncPush } from "@/lib/syncEngine";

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

  const count = await db.transaction("rw", db.expenses, db.mutations, db.calcCache, async () => {
    const rows = await db.expenses
      .where("workspaceId").equals(workspaceId)
      .filter((e) => e.category === fromCategory && !e.deletedAt)
      .toArray();
    if (rows.length === 0) return 0;

    const now = Date.now();
    await db.expenses.bulkPut(rows.map((e) => ({ ...e, category: toCategory, updatedAt: now })));

    for (const e of rows) {
      await Dexie.waitFor(enqueueMutation({
        table: "expenses",
        operation: "upsert",
        id: e.id,
        data: { category: toCategory },
        idempotencyKey: makeIdempotencyKey(),
      }, workspaceId));
    }

    const months = new Set(rows.map((e) => `${workspaceId}-${e.month}-${e.year}`));
    await db.calcCache.bulkDelete([...months]);
    return rows.length;
  });

  if (count > 0) trySyncPush(workspaceId, true);
  return count;
}
