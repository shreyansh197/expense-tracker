"use client";

import { useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import { useMonthContext } from "@/hooks/useMonthContext";
import { resolveMonthBudget } from "@/lib/notificationDigest";
import { sumMoney, subMoney } from "@/lib/money";
import { wishSavings, type WishSavings } from "@/lib/wishSavings";

/**
 * The wishlist's money, worked out from the ledger every time: what closed
 * months left over since the list began, less what bought things took, and
 * when each of the rest should be covered. Null until entries have loaded
 * or while there is no budget.
 */
export function useWishSavings(): WishSavings | null {
  const { settings } = useSettings();
  const all = useAllExpenses();
  const { ctx, picture } = useMonthContext();
  const list = settings.wishlist;

  return useMemo(() => {
    if (!all || !ctx || !picture || !list) return null;
    const byMonth = new Map<string, { spent: number[]; count: number }>();
    for (const e of all) {
      const k = `${e.year}-${e.month}`;
      const b = byMonth.get(k) ?? { spent: [], count: 0 };
      b.spent.push(e.amount);
      b.count++;
      byMonth.set(k, b);
    }
    return wishSavings({
      wishlist: list,
      now: new Date(),
      tally: (month, year) => {
        const b = byMonth.get(`${year}-${month}`);
        return { budget: resolveMonthBudget(settings, month, year), spent: b ? sumMoney(b.spent) : 0, count: b?.count ?? 0 };
      },
      thisMonthLeftover: Math.max(0, subMoney(picture.budget, picture.forecast.projected)),
      typicalLeftover: ctx.typicalMonthlySurplus,
      rollover: !!settings.rolloverEnabled,
    });
  }, [all, ctx, picture, list, settings]);
}
