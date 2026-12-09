"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getActiveWorkspaceId, subscribeAuth } from "@/lib/authClient";
import { db } from "@/lib/db";
import {
  makeIdempotencyKey,
  enqueueMutation,
  prepareMutation,
  trySyncPush,
  generateUUID,
} from "@/lib/syncEngine";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { toExpense } from "@/lib/mappers";
import type { Expense, ExpenseInput, SyncStatus } from "@/types";

/** Invalidate the calc cache entry for a given month/year. */
async function invalidateCalcCache(wid: string, month: number, year: number) {
  await db.calcCache.delete(`${wid}-${month}-${year}`);
}

const EMPTY: Expense[] = [];

/** Delete one entry here and queue the delete for the server. */
export async function deleteExpenseRecord(id: string): Promise<void> {
  const workspace = getActiveWorkspaceId();
  if (!workspace) throw new Error("Sign in before deleting an expense.");

  await db.transaction("rw", db.expenses, db.mutations, db.calcCache, async () => {
    const existing = await db.expenses.get(id);
    if (existing && existing.workspaceId !== workspace) throw new Error("Expense not found in the active workspace.");

    // Optimistic IDB delete
    await db.expenses.delete(id);

    if (existing) await invalidateCalcCache(workspace, existing.month, existing.year);

    await enqueueMutation({
      table: "expenses",
      operation: "delete",
      id,
      data: {},
      idempotencyKey: makeIdempotencyKey(),
    }, workspace);
  });

  trySyncPush(workspace, true);
}

export function useExpenses(month: number, year: number) {
  // Reactively subscribe to auth state so the hook re-runs when workspaceId
  // becomes available (e.g. after SSR hydration or delayed auth init).
  const wid = useSyncExternalStore(subscribeAuth, getActiveWorkspaceId, () => null);

  const queryResult = useDexieQuery(
    async () => {
      if (!wid) return EMPTY;
      const rows = await db.expenses
        .where("[workspaceId+month+year]")
        .equals([wid, month, year])
        .toArray();
      return rows
        .filter(r => !r.deletedAt)
        .map(toExpense)
        .sort((a, b) => a.day - b.day);
    },
    [wid, month, year],
    EMPTY,
  );

  const expenses = queryResult;
  const loading = queryResult === EMPTY && wid !== null;
  const syncStatus: SyncStatus = "synced";

  /** Adds the expense and resolves with its id, so callers can offer Undo (deleteExpense(id)). */
  const addExpense = useCallback(async (input: ExpenseInput): Promise<string> => {
    const workspace = getActiveWorkspaceId();
    if (!workspace) throw new Error("Sign in before adding an expense.");

    const id = generateUUID();
    // Encrypt before the transaction: awaiting WebCrypto inside it deadlocks (see prepareMutation).
    const mutation = await prepareMutation({
      table: "expenses",
      operation: "upsert",
      id,
      data: {
        category: input.category,
        amount: input.amount,
        currency: input.currency || null,
        day: input.day,
        month: input.month,
        year: input.year,
        remark: input.remark || null,
        isRecurring: input.isRecurring ?? false,
        recurringId: input.recurringId || null,
      },
      idempotencyKey: makeIdempotencyKey(),
    });

    await db.transaction("rw", db.expenses, db.mutations, db.calcCache, async () => {
      await db.expenses.put({
        id,
        workspaceId: workspace,
        category: input.category,
        amount: input.amount,
        currency: input.currency,
        day: input.day,
        month: input.month,
        year: input.year,
        remark: input.remark,
        isRecurring: input.isRecurring ?? false,
        recurringId: input.recurringId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        deletedAt: null,
      });

      await enqueueMutation(mutation, workspace);
      await invalidateCalcCache(workspace, input.month, input.year);
    });
    trySyncPush(workspace, true);
    return id;
  }, []);

  const updateExpense = useCallback(async (id: string, updates: Partial<ExpenseInput>) => {
    const workspace = getActiveWorkspaceId();
    if (!workspace) throw new Error("Sign in before updating an expense.");

    const mutation = await prepareMutation({
      table: "expenses",
      operation: "upsert",
      id,
      data: { ...updates },
      idempotencyKey: makeIdempotencyKey(),
    });

    await db.transaction("rw", db.expenses, db.mutations, db.calcCache, async () => {
      const existing = await db.expenses.get(id);
      if (!existing || existing.workspaceId !== workspace) throw new Error("Expense not found in the active workspace.");
      await invalidateCalcCache(workspace, existing.month, existing.year);
      await db.expenses.put({ ...existing, ...updates, updatedAt: Date.now() });
      if (updates.month || updates.year) {
        await invalidateCalcCache(workspace, updates.month ?? existing.month, updates.year ?? existing.year);
      }

      await enqueueMutation(mutation, workspace);
    });

    trySyncPush(workspace, true);
  }, []);

  const deleteExpense = useCallback((id: string) => deleteExpenseRecord(id), []);

  const deleteExpenses = useCallback(async (ids: string[]) => {
    const workspace = getActiveWorkspaceId();
    if (!workspace) throw new Error("Sign in before deleting expenses.");

    await db.transaction("rw", db.expenses, db.mutations, db.calcCache, async () => {
      const existing = await db.expenses.bulkGet(ids);
      const invalidated = new Set<string>();
      for (const e of existing) {
        if (e) {
          if (e.workspaceId !== workspace) throw new Error("Expense not found in the active workspace.");
          const key = `${e.month}-${e.year}`;
          if (!invalidated.has(key)) {
            invalidated.add(key);
            await invalidateCalcCache(workspace, e.month, e.year);
          }
        }
      }

      // Optimistic IDB delete
      await db.expenses.bulkDelete(ids);

      for (const id of ids) {
        await enqueueMutation({
          table: "expenses",
          operation: "delete",
          id,
          data: {},
          idempotencyKey: makeIdempotencyKey(),
        }, workspace);
      }
    });

    trySyncPush(workspace, true);
  }, []);


  return {
    expenses,
    allExpenses: expenses,
    loading,
    syncStatus,
    addExpense,
    updateExpense,
    deleteExpense,
    deleteExpenses,
  };
}
