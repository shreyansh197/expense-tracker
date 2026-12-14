"use client";

import { useMemo } from "react";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/stores/uiStore";
import { useCalculationsContext } from "@/contexts/CalculationsContext";
import { useHistoricalData } from "@/hooks/useHistoricalData";
import { getAllCategories } from "@/lib/categories";
import { getDaysInMonth, formatCurrency as formatMoney } from "@/lib/utils";
import { getEvenDailyShare } from "@/lib/dayLedger";
import { buildTips, type Tip } from "@/lib/monthTips";
import { buildHomeColors } from "@/components/home/palette";
import {
  forecastMonth,
  getMonthSpine,
  getCategoryLedger,
  getMonthDelta,
  getUnderShareStreak,
  getDayOfWeekFactors,
  detectOutliers,
  splitSpend,
  type MonthForecast,
  type MonthSpine,
  type CategoryRow,
  type MonthDelta,
  type MonthRate,
  type Outlier,
} from "@/lib/monthModel";
import type { CategoryId, CategoryMeta, Expense } from "@/types";
import { subMoney } from "@/lib/money";
import { roomFor } from "@/lib/wishSavings";

/** One bar of the six-month ridge. */
export interface RidgeMonth {
  month: number;
  year: number;
  label: string;
  total: number;
  committed: number;
  /** True for the month being viewed. */
  current: boolean;
  over: boolean;
}

export interface MonthLedger {
  month: number;
  year: number;
  label: string;
  daysInMonth: number;
  budget: number;
  /** Of `budget`, what rolled over from last month (0 when rollover is off).
   *  The rest is the month's own plan. */
  carried: number;
  /** Kept out of the daily figure this month by the wishlist's "make room". */
  room: number;
  dailyShare: number;
  loading: boolean;

  expenses: Expense[];
  forecast: MonthForecast;
  spine: MonthSpine;
  categories: CategoryRow[];
  outliers: Outlier[];
  delta: MonthDelta;
  ridge: RidgeMonth[];
  streak: number;
  tips: Tip[];

  meta: CategoryMeta[];
  colors: Record<string, string>;
  categoryName: (id: CategoryId) => string;
}

export function useMonthLedger(): MonthLedger {
  const { currentMonth: month, currentYear: year } = useUIStore();
  const { expenses, loading } = useExpenses(month, year);
  const { settings } = useSettings();
  const calcs = useCalculationsContext();
  const historical = useHistoricalData(month, year, 6);

  const meta = useMemo(
    () => getAllCategories(settings.customCategories ?? [], settings.hiddenDefaults ?? []),
    [settings.customCategories, settings.hiddenDefaults],
  );

  return useMemo(() => {
    const daysInMonth = getDaysInMonth(month, year);
    const budget = calcs.effectiveBudget;
    // What last month left over, when rollover is on. Shown beside the
    // budget so a ₹74,953 month on a ₹40,000 plan explains itself.
    const carried = (() => {
      if (!settings.rolloverEnabled) return 0;
      const pm = month === 1 ? 12 : month - 1;
      const py = month === 1 ? year - 1 : year;
      const c = settings.rolloverHistory?.[`${py}-${String(pm).padStart(2, "0")}`] ?? 0;
      return c > 0 && c < budget ? c : 0;
    })();
    const dailyShare = getEvenDailyShare(budget, daysInMonth);
    const now = new Date();

    // The forecast wants each past month's DISCRETIONARY total with that
    // month's own length — not its gross total, because recurring payments
    // are added back exactly from the schedule and would otherwise be
    // counted twice.
    // Months with no entries are months before you started (or a gap), not
    // months of spending nothing — counting them as zero dragged a new
    // user's forecast far below what they actually spend.
    const past = historical.months.filter(
      (m) => !(m.month === month && m.year === year) && (m.count ?? m.expenses.length) > 0,
    );
    const history: MonthRate[] = past.map((m) => ({
      month: m.month,
      year: m.year,
      discretionary: splitSpend(m.expenses, m.month, m.year).discretionary,
      days: getDaysInMonth(m.month, m.year),
    }));

    const forecast = forecastMonth({
      expenses,
      recurring: settings.recurringExpenses ?? [],
      month,
      year,
      now,
      history,
    });

    // The wishlist's "make room" is kept out of the daily figure — not out
    // of the budget: going into it isn't going over.
    const room = roomFor(settings.wishlist, month, year);
    const spine = getMonthSpine(subMoney(budget, room), forecast.spent, forecast.committedToCome, forecast.remainingDays);

    // Compare like with like: on the 8th, measure last month's first 8 days.
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prev = historical.months.find((m) => m.month === prevMonth && m.year === prevYear);
    const isCurrent = month === now.getMonth() + 1 && year === now.getFullYear();
    const delta = getMonthDelta(
      forecast.spent,
      prev?.expenses ?? [],
      prevMonth,
      prevYear,
      isCurrent ? now.getDate() : undefined,
    );

    const ridge: RidgeMonth[] = historical.months.map((m) => {
      const split = splitSpend(m.expenses, m.month, m.year);
      return {
        month: m.month,
        year: m.year,
        label: m.label,
        total: m.total,
        committed: split.committed,
        current: m.month === month && m.year === year,
        over: budget > 0 && m.total > budget,
      };
    });

    const metaById = new Map(meta.map((c) => [c.id, c]));
    const categoryName = (id: CategoryId) => metaById.get(id)?.label ?? id;

    // The weekday shape comes from the same window the forecast uses, so a
    // tip about Saturdays and the projection it feeds never disagree.
    const windowStart = new Date(year, month - 1, 1);
    const windowEnd = new Date(year, month - 1, Math.max(1, forecast.completedDays));
    const weekdayFactors = getDayOfWeekFactors(expenses, windowStart, windowEnd);

    const categories = getCategoryLedger(expenses, month, year, settings.categoryBudgets ?? {});
    const streak = getUnderShareStreak(expenses, dailyShare, now);
    const today = isCurrent ? now.getDate() : 0;

    return {
      month,
      year,
      label: new Date(year, month - 1, 1).toLocaleString("en", { month: "long", year: "numeric" }),
      daysInMonth,
      budget,
      carried,
      room,
      dailyShare,
      loading,
      expenses,
      forecast,
      spine,
      categories,
      outliers: detectOutliers(expenses, month, year),
      delta,
      ridge,
      streak,
      tips: buildTips({
        expenses,
        categories,
        forecast,
        spine,
        delta,
        weekdayFactors,
        streak,
        budget,
        dailyShare,
        month,
        year,
        daysInMonth,
        today,
        money: (v: number) => formatMoney(v, settings.currency),
        categoryName,
      }),
      meta,
      colors: buildHomeColors(meta),
      categoryName,
    };
  }, [
    month,
    year,
    expenses,
    loading,
    meta,
    settings.recurringExpenses,
    settings.categoryBudgets,
    calcs.effectiveBudget,
    settings.rolloverEnabled,
    settings.rolloverHistory,
    settings.wishlist,
    historical.months,
  ]);
}
