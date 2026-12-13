"use client";

import { useSyncExternalStore } from "react";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { db } from "@/lib/db";
import { getActiveWorkspaceId, subscribeAuth } from "@/lib/authClient";
import { toExpense } from "@/lib/mappers";
import type { Expense } from "@/types";

const EMPTY: Expense[] = [];

/**
 * Every live entry in the workspace, for the screens that look across months:
 * the month card (how many months in a row held), the year card, and the
 * yearly view of repeating payments. A personal ledger is a few thousand
 * rows; this is one indexed read, kept live.
 *
 * `null` until the first read has finished, so a card never draws from an
 * empty ledger and then jumps.
 */
export function useAllExpenses(): Expense[] | null {
  const wid = useSyncExternalStore(subscribeAuth, getActiveWorkspaceId, () => null);
  const rows = useDexieQuery<Expense[] | null>(
    async () => {
      if (!wid) return EMPTY;
      const all = await db.expenses.where("workspaceId").equals(wid).toArray();
      return all.filter((r) => !r.deletedAt).map(toExpense);
    },
    [wid],
    null,
  );
  return rows;
}
