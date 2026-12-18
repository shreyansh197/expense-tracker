"use client";

import { useMemo, useSyncExternalStore } from "react";
import { getActiveWorkspaceId, subscribeAuth } from "@/lib/authClient";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { useSettings } from "@/hooks/useSettings";
import { db } from "@/lib/db";
import { addMoney } from "@/lib/money";
import { getAllCategories } from "@/lib/categories";
import { committedPerMonth } from "@/lib/recurring";

/** One mark per month kept, oldest first. Two years is as far back as a row of them reads. */
export const MARKS = 21;

export interface YouLedger {
  loading: boolean;
  /** Everything ever logged. */
  entries: number;
  /** The first month with anything in it, as "Mar 2024". */
  since: string | null;
  monthsKept: number;
  monthsUnder: number;
  /** Most recent MARKS months, oldest first. Hollow where the month went over. */
  marks: { key: string; over: boolean }[];
  /** Whether anything has been logged today. */
  loggedToday: boolean;
  budget: number;
  monthOverride: number | null;
  recurringTotal: number;
  recurringCount: number;
  categoryCount: number;
  cappedCount: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const EMPTY = { count: 0, totals: [] as { key: string; total: number }[], today: false };

/**
 * What the You page knows about you.
 *
 * The figures here are the page's one reward, so they are read from the
 * whole ledger rather than the six months the Month screen keeps in hand:
 * "fourteen of twenty-one months under" is only worth printing if it
 * counts every month there has been.
 *
 * It is a full pass over the table, which is why it lives on this page
 * and not on a hot one. A personal ledger is a few thousand rows.
 */
export function useYouLedger(): YouLedger {
  const wid = useSyncExternalStore(subscribeAuth, getActiveWorkspaceId, () => null);
  const { settings } = useSettings();

  const raw = useDexieQuery(
    async () => {
      if (!wid) return EMPTY;
      const rows = await db.expenses.where("workspaceId").equals(wid).toArray();
      const live = rows.filter((r) => !r.deletedAt);
      const by = new Map<string, number>();
      for (const r of live) {
        const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
        by.set(key, addMoney(by.get(key) ?? 0, r.amount));
      }
      const now = new Date();
      const today = live.some(
        (r) =>
          r.day === now.getDate() &&
          r.month === now.getMonth() + 1 &&
          r.year === now.getFullYear(),
      );
      return {
        count: live.length,
        totals: [...by.entries()]
          .map(([key, total]) => ({ key, total }))
          .sort((a, b) => a.key.localeCompare(b.key)),
        today,
      };
    },
    [wid],
    EMPTY,
  );

  return useMemo(() => {
    const budgets = settings.monthlyBudgets ?? {};
    // A month is under if it came in at or below whatever it was given —
    // its own figure where one was set, the default where none was.
    const judged = raw.totals.map((m) => ({
      key: m.key,
      over: (budgets[m.key] ?? settings.salary) > 0 && m.total > (budgets[m.key] ?? settings.salary),
    }));

    const now = new Date();
    const thisKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const first = raw.totals[0]?.key;
    const recurring = (settings.recurringExpenses ?? []).filter((r) => r.active);
    const cats = getAllCategories(settings.customCategories ?? [], settings.hiddenDefaults ?? []);
    const caps = settings.categoryBudgets ?? {};

    return {
      loading: raw === EMPTY,
      entries: raw.count,
      since: first ? `${MONTHS[Number(first.slice(5)) - 1]} ${first.slice(0, 4)}` : null,
      monthsKept: judged.length,
      monthsUnder: judged.filter((m) => !m.over).length,
      marks: judged.slice(-MARKS),
      loggedToday: raw.today,
      // What comes in each month; a month's own figure (an estimate in the month the app started, or one set by hand) is shown beside it.
      budget: settings.salary > 0 ? settings.salary : (budgets[thisKey] ?? 0),
      monthOverride: budgets[thisKey] ?? null,
      // Each rule's monthly share: a yearly premium is a twelfth of itself a month.
      recurringTotal: committedPerMonth(recurring),
      recurringCount: recurring.length,
      categoryCount: cats.length,
      cappedCount: cats.filter((c) => (caps[c.id] ?? 0) > 0).length,
    };
  }, [raw, settings]);
}
