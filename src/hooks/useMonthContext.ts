"use client";

import { useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useHistoricalData } from "@/hooks/useHistoricalData";
import { buildMonthPicture, resolveMonthBudget, type MonthPicture } from "@/lib/notificationDigest";
import { typicalMonthlySurplus, type MonthContext } from "@/lib/wishlist";
import { roomFor } from "@/lib/wishSavings";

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
  const dayKey = now.getDate();

  return useMemo(() => {
    const budget = resolveMonthBudget(settings, month, year);
    if (!(budget > 0)) return { ctx: null, picture: null, loading: false };
    const expenses = hist.months.flatMap((m) => m.expenses);
    const picture = buildMonthPicture({
      expenses,
      recurring: settings.recurringExpenses ?? [],
      budget,
      month,
      year,
      now: new Date(),
      reserve: roomFor(settings.wishlist, month, year),
    });
    const past = hist.months
      .filter((m) => !(m.month === month && m.year === year))
      .map((m) => ({ budget: resolveMonthBudget(settings, m.month, m.year), total: m.total, count: m.count }));
    return {
      ctx: { spine: picture.spine, forecast: picture.forecast, month, year, typicalMonthlySurplus: typicalMonthlySurplus(past) },
      picture,
      loading: false,
    };
    // dayKey: a new day is a new answer, even with nothing else changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, hist.months, month, year, dayKey]);
}
