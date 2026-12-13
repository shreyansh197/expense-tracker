/**
 * The year on paper: what the year card shows.
 *
 * Everything here is counted, never estimated. Days written down are days a
 * person logged something themselves — the app logging rent for them on the
 * 5th does not count as them showing up.
 */

import type { Expense } from "@/types";
import { getDaySummaries, getEvenDailyShare } from "./dayLedger";
import { isCommitted } from "./monthModel";
import { subMoney, sumMoney } from "./money";

export type DayMark = "under" | "over" | "none";

export interface YearMonth {
  month: number;
  name: string;
  budget: number;
  spent: number;
  /** budget − spent. */
  diff: number;
  /** Whether anything was logged in it. */
  logged: boolean;
  /** True only for months that have finished (or are today's, up to today). */
  counted: boolean;
  held: boolean;
  /** One mark per day of the month. */
  days: DayMark[];
}

export interface YearReview {
  year: number;
  months: YearMonth[];
  /** Days with at least one entry the person logged themselves. */
  daysWritten: number;
  /** The longest unbroken run of such days. */
  longestRun: number;
  /** Months that finished and held, out of months that finished with a budget. */
  monthsHeld: number;
  monthsCounted: number;
  /** Sum over finished months of budget − spent. Negative means over in all. */
  leftOver: number;
}

const DAY_MS = 86_400_000;

export function reviewYear(
  expenses: readonly Expense[],
  year: number,
  budgetFor: (month: number) => number,
  now: Date = new Date(),
): YearReview {
  const live = expenses.filter((e) => !e.deletedAt && e.year === year);
  const nowKey = now.getFullYear() * 12 + now.getMonth() + 1;

  const months: YearMonth[] = [];
  for (let m = 1; m <= 12; m++) {
    const n = new Date(year, m, 0).getDate();
    const own = live.filter((e) => e.month === m);
    const budget = budgetFor(m);
    const spent = sumMoney(own.map((e) => e.amount));
    const key = year * 12 + m;
    const finished = key < nowKey;
    const share = getEvenDailyShare(budget, n);
    const summaries = getDaySummaries(own as Expense[], m, year, share);
    const isNow = key === nowKey;
    const days: DayMark[] = summaries.map((d) => {
      if (key > nowKey || (isNow && d.day > now.getDate())) return "none";
      if (d.count === 0) return "none";
      return d.over ? "over" : "under";
    });
    months.push({
      month: m,
      name: new Date(year, m - 1, 1).toLocaleString("en", { month: "long" }),
      budget,
      spent,
      diff: subMoney(budget, spent),
      logged: own.length > 0,
      counted: finished && own.length > 0 && budget > 0,
      held: budget > 0 && spent <= budget,
      days,
    });
  }

  // Days the person wrote something down themselves, as day numbers.
  const written = new Set<number>();
  for (const e of live) {
    if (isCommitted(e)) continue;
    written.add(Math.round(Date.UTC(e.year, e.month - 1, e.day) / DAY_MS));
  }
  const sorted = [...written].sort((a, b) => a - b);
  let longestRun = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    if (run > longestRun) longestRun = run;
  }

  const counted = months.filter((m) => m.counted);
  return {
    year,
    months,
    daysWritten: written.size,
    longestRun,
    monthsHeld: counted.filter((m) => m.held).length,
    monthsCounted: counted.length,
    leftOver: sumMoney(counted.map((m) => m.diff)),
  };
}
