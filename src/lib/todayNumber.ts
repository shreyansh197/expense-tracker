/**
 * Today's number, worked out one way for every screen that shows it: Today's
 * hero, "Tomorrow, if you stop here", and "Should I?" (the add form and the
 * wishlist). Before this, "Should I?" spread today's spending over the whole
 * month and showed ₹1,903 a day while Today said ₹1,491 left.
 *
 *  - allowance: what today's number was when the day began — what is free
 *    plus today's own hand-logged spends, over the days left with today in.
 *  - left: the allowance less today's hand-logged spends, rupee for rupee.
 *  - tomorrow: what is free now, over the days after today.
 *
 * Bills the app logged for you are not "today's spends": they were already
 * held back as "to come", so they never move today's number.
 */
import type { Expense } from "@/types";
import { sumMoney } from "./money";

export interface TodayFigures {
  allowance: number;
  left: number;
  tomorrow: number;
}

export function todayFigures(free: number, spentTodayByHand: number, daysCounted: number): TodayFigures {
  const allowance = daysCounted > 0 ? Math.floor((free + spentTodayByHand) / daysCounted) : Math.floor(free);
  return {
    allowance,
    left: allowance - spentTodayByHand,
    tomorrow: daysCounted > 1 ? Math.max(0, Math.floor(free / (daysCounted - 1))) : 0,
  };
}

/** Today's hand-logged spends (not the bills the app logged), in a month's expenses. */
export function spentTodayByHand(expenses: readonly Expense[], day: number, month: number, year: number): number {
  return sumMoney(
    expenses
      .filter((e) => e.day === day && e.month === month && e.year === year && !e.deletedAt && !e.recurringId)
      .map((e) => e.amount),
  );
}
