"use client";

import { roomFor } from "@/lib/wishSavings";
import { useMemo } from "react";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/stores/uiStore";
import { useCalculationsContext } from "@/contexts/CalculationsContext";
import { getAllCategories } from "@/lib/categories";
import { getDaysInMonth } from "@/lib/utils";
import { subMoney, sumMoney } from "@/lib/money";
import {
  getEvenDailyShare,
  getDaySummaries,
  getPlannedByDay,
  getPlannedTotal,
  rankCategories,
  guessCategory,
  getRepeatCandidate,
  type DaySummary,
  type PlannedItem,
} from "@/lib/dayLedger";
import { buildHomeColors } from "./palette";
import type { CategoryId, CategoryMeta, Expense } from "@/types";

export interface HomeLedger {
  month: number;
  year: number;
  daysInMonth: number;
  /** The day the screen treats as "today": the real date in the current
   *  month, the last day of a past month, 0 for a month not started yet. */
  today: number;
  /** True only when the user is looking at the month they are living in. */
  isCurrentMonth: boolean;
  /** Days left after today — what the per-day figure is divided by. */
  daysRemaining: number;

  budget: number;
  spent: number;
  remaining: number;
  /** Recurring payments still due this month (today's included until they
   *  are logged). Drawn as rings; already spoken for. */
  committedToCome: number;
  /** remaining − committedToCome: the money that is actually free. The same
   *  figure Month calls headroom, so the two screens never disagree. */
  free: number;
  /** Kept out of `free` this month by the wishlist's "make room". */
  room: number;
  /** Budget ÷ days in month: the line between a black dot and a red one. */
  dailyShare: number;
  /** What is free per remaining day, after the recurring still to come.
   *  Negative when the month is overspent. */
  perDay: number;

  expenses: Expense[];
  loading: boolean;
  summaries: DaySummary[];
  plannedByDay: Map<number, PlannedItem[]>;
  plannedTotalFor: (day: number) => number;
  expensesFor: (day: number) => Expense[];
  totalFor: (day: number) => number;

  categories: CategoryMeta[];
  /** Same list, most-used first — the order of the quick-log row. */
  ranked: CategoryMeta[];
  colors: Record<string, string>;
  categoryName: (id: CategoryId) => string;
  /** The category the Add button opens on, guessed from the time of day. */
  suggested: CategoryId | null;
  /** Yesterday's last manual expense, for the "… again" chip. */
  repeat: Expense | null;
}

export interface HomeWriters {
  addExpense: ReturnType<typeof useExpenses>["addExpense"];
  updateExpense: ReturnType<typeof useExpenses>["updateExpense"];
  deleteExpense: ReturnType<typeof useExpenses>["deleteExpense"];
}

export function useHomeLedger(): HomeLedger & HomeWriters {
  const { currentMonth: month, currentYear: year } = useUIStore();
  // One subscription for the whole screen: the writers come from the same
  // hook so HomeScreen does not have to open a second Dexie query.
  const { expenses, loading, addExpense, updateExpense, deleteExpense } = useExpenses(month, year);
  const { settings } = useSettings();
  const calcs = useCalculationsContext();

  const categories = useMemo(
    () => getAllCategories(settings.customCategories ?? [], settings.hiddenDefaults ?? []),
    [settings.customCategories, settings.hiddenDefaults],
  );

  const ledger = useMemo(() => {
    const daysInMonth = getDaysInMonth(month, year);
    const now = new Date();
    const nowMonth = now.getMonth() + 1;
    const nowYear = now.getFullYear();
    const isCurrentMonth = month === nowMonth && year === nowYear;
    const isPast = year < nowYear || (year === nowYear && month < nowMonth);
    const today = isCurrentMonth ? now.getDate() : isPast ? daysInMonth : 0;

    const budget = calcs.effectiveBudget;
    const spent = calcs.monthlyTotal;
    const remaining = calcs.remaining;
    const daysRemaining = calcs.daysRemaining;
    const dailyShare = getEvenDailyShare(budget, daysInMonth);
    // Same window as Month's forecast (from today, unlogged only), so rent
    // being auto-logged on the 1st moves money from "to come" to "spent"
    // and the daily figure does not jump.
    const committedToCome = sumMoney(
      Array.from(
        getPlannedByDay(settings.recurringExpenses ?? [], expenses, month, year, Math.max(1, today)).values(),
      ).map((items) => getPlannedTotal(items)),
    );
    // The wishlist's "make room" is kept out of what is free to spend.
    const room = roomFor(settings.wishlist, month, year);
    const free = subMoney(subMoney(remaining, committedToCome), room);
    const perDay = daysRemaining > 0 ? Math.floor(free / daysRemaining) : free;

    const summaries = getDaySummaries(expenses, month, year, dailyShare);
    // Only days still ahead get a dashed ring; a recurring payment whose day
    // has passed has either been logged already or been missed, and either
    // way it is not "coming up".
    const plannedByDay = getPlannedByDay(
      settings.recurringExpenses ?? [],
      expenses,
      month,
      year,
      today + 1,
    );

    const byDay = new Map<number, Expense[]>();
    for (const e of expenses) {
      const list = byDay.get(e.day);
      if (list) list.push(e);
      else byDay.set(e.day, [e]);
    }

    const ids = categories.map((c) => c.id);
    const rankedIds = rankCategories(expenses, ids, now);
    const metaById = new Map(categories.map((c) => [c.id, c]));
    const ranked = rankedIds.map((id) => metaById.get(id)).filter((c): c is CategoryMeta => !!c);

    return {
      month,
      year,
      daysInMonth,
      today,
      isCurrentMonth,
      daysRemaining,
      budget,
      spent,
      remaining,
      committedToCome,
      room,
      free,
      dailyShare,
      perDay,
      expenses,
      loading,
      summaries,
      plannedByDay,
      plannedTotalFor: (day: number) => getPlannedTotal(plannedByDay.get(day)),
      expensesFor: (day: number) =>
        (byDay.get(day) ?? [])
          .slice()
          .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
      totalFor: (day: number) => sumMoney((byDay.get(day) ?? []).map((e) => e.amount)),
      categories,
      ranked,
      colors: buildHomeColors(categories),
      categoryName: (id: CategoryId) => metaById.get(id)?.label ?? id,
      suggested: guessCategory(expenses, now, ids[0] ?? null),
      repeat: isCurrentMonth ? getRepeatCandidate(expenses, now) : null,
    };
  }, [
    month,
    year,
    expenses,
    loading,
    categories,
    settings.recurringExpenses,
    settings.wishlist,
    calcs.effectiveBudget,
    calcs.monthlyTotal,
    calcs.remaining,
    calcs.daysRemaining,
  ]);

  return useMemo(
    () => ({ ...ledger, addExpense, updateExpense, deleteExpense }),
    [ledger, addExpense, updateExpense, deleteExpense],
  );
}
