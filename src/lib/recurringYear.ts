/**
 * What renews quietly.
 *
 * ₹649 a month is a shrug; ₹7,788 a year is a decision. This turns each
 * repeating payment into its yearly cost, and reads the entries the rule has
 * already logged to find the ones whose price went up since — the app logs
 * the amount that was charged at the time, so an edit to the rule leaves the
 * old price behind in the history.
 */

import type { Expense, RecurringExpense } from "@/types";
import { mulMoney, subMoney, sumMoney } from "./money";
import { monthlyEquivalent } from "./recurring";

const PER_YEAR: Record<RecurringExpense["frequency"], number> = {
  monthly: 12,
  weekly: 52,
  "bi-weekly": 26,
  quarterly: 4,
  annual: 1,
};

export interface PriceRise {
  from: number;
  to: number;
  /** When the new price first appeared. */
  month: number;
  year: number;
  /** Signed percent change, rounded. */
  pct: number;
  /** What the rise costs over a year at this rule's frequency. */
  perYear: number;
}

export interface RecurringYearRow {
  rule: RecurringExpense;
  perYear: number;
  perMonth: number;
  rise: PriceRise | null;
}

export interface RecurringYear {
  rows: RecurringYearRow[];
  /** Every active rule, a year of it. */
  perYear: number;
  /** How many rules went up in the window. */
  risen: number;
  /** What those rises add over a year. */
  riseCostPerYear: number;
}

/**
 * The most recent price rise for one rule, read from the entries it logged
 * within the window. A drop is not reported; neither is a rise smaller than
 * one rupee, which is rounding.
 */
export function findPriceRise(
  rule: RecurringExpense,
  history: readonly Expense[],
): PriceRise | null {
  const own = history
    .filter((e) => !e.deletedAt && e.recurringId === rule.id)
    .sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day);
  let rise: PriceRise | null = null;
  for (let i = 1; i < own.length; i++) {
    const before = own[i - 1].amount;
    const after = own[i].amount;
    const step = subMoney(after, before);
    if (step >= 1) {
      rise = {
        from: before,
        to: after,
        month: own[i].month,
        year: own[i].year,
        pct: before > 0 ? Math.round((step / before) * 100) : 0,
        perYear: mulMoney(step, PER_YEAR[rule.frequency ?? "monthly"] ?? 12),
      };
    } else if (step <= -1) {
      // Came back down: whatever rose before is no longer costing more.
      rise = null;
    }
  }
  return rise;
}

/** The yearly view of the active rules, dearest first. */
export function recurringYear(
  rules: readonly RecurringExpense[],
  history: readonly Expense[],
): RecurringYear {
  const rows = rules
    .filter((r) => r.active)
    .map((rule) => ({
      rule,
      perYear: mulMoney(rule.amount, PER_YEAR[rule.frequency ?? "monthly"] ?? 12),
      perMonth: monthlyEquivalent(rule),
      rise: findPriceRise(rule, history),
    }))
    .sort((a, b) => b.perYear - a.perYear);
  const risen = rows.filter((r) => r.rise);
  return {
    rows,
    perYear: sumMoney(rows.map((r) => r.perYear)),
    risen: risen.length,
    riseCostPerYear: sumMoney(risen.map((r) => r.rise!.perYear)),
  };
}
