"use client";

import { useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/stores/uiStore";
import { useHistoricalData } from "@/hooks/useHistoricalData";
import { buildMonthPicture, type MonthPicture } from "@/lib/notificationDigest";
import { resolveMonthBudgetFor } from "@/lib/onboarding";
import { typicalMonthlySurplus, type MonthContext } from "@/lib/wishlist";
import { spentTodayByHand, todayFigures } from "@/lib/todayNumber";

/**
 * The month you are living in, as the affordability check needs it: what is
 * spent, what is still to come, the pace you spend at, and what an ordinary
 * month leaves over. Always the real current month — paging Month back to
 * March does not change whether you can buy something today.
 *
 * `ctx` is null until there is a budget to answer against.
 */
export function useMonthContext(): { ctx: MonthContext | null; picture: MonthPicture | null; loading: boolean } {
  const { settings } = useSettings();
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const hist = useHistoricalData(month, year, 6);
  const dayKey = useUIStore((s) => s.dayKey);

  return useMemo(() => {
    const expenses = hist.months.flatMap((m) => m.expenses);
    const budget = resolveMonthBudgetFor(settings, month, year, expenses);
    if (!(budget > 0)) return { ctx: null, picture: null, loading: false };
    const picture = buildMonthPicture({
      expenses,
      recurring: settings.recurringExpenses ?? [],
      budget,
      month,
      year,
      now: new Date(),
    });
    const past = hist.months
      .filter((m) => !(m.month === month && m.year === year))
      .map((m) => ({ budget: resolveMonthBudgetFor(settings, m.month, m.year, m.expenses), total: m.total, count: m.count }));
    // Today as the Today screen works it out, so "Should I?" shows the same number.
    const day = new Date().getDate();
    const daysCounted = new Date(year, month, 0).getDate() - day + 1;
    const free = picture.spine.headroom;
    const figures = todayFigures(free, spentTodayByHand(expenses, day, month, year), daysCounted);
    return {
      ctx: {
        spine: picture.spine,
        forecast: picture.forecast,
        month,
        year,
        typicalMonthlySurplus: typicalMonthlySurplus(past),
        firstMonth: !past.some((m) => m.count > 0),
        today: { left: figures.left, free, daysCounted },
      },
      picture,
      loading: false,
    };
    // dayKey: a new day is a new answer, even with nothing else changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, hist.months, month, year, dayKey]);
}
