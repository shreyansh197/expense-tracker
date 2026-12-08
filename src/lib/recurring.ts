import type { RecurringExpense, RecurringFrequency } from "@/types";
import { mulMoney, sumMoney } from "@/lib/money";
import { getRecurringOccurrenceDays } from "@/lib/dayLedger";

/**
 * How many of each frequency fall in an average month. A yearly payment is
 * a twelfth of itself per month, not the whole of itself.
 */
const PER_MONTH: Record<RecurringFrequency, number> = {
  monthly: 1,
  weekly: 52 / 12,
  "bi-weekly": 26 / 12,
  quarterly: 1 / 3,
  annual: 1 / 12,
};

export const FREQUENCY_LABEL: Record<RecurringFrequency, string> = {
  monthly: "Monthly",
  weekly: "Weekly",
  "bi-weekly": "Every 2 weeks",
  quarterly: "Every 3 months",
  annual: "Yearly",
};

/** A rule's share of a month: what it costs you per month on average. */
export function monthlyEquivalent(r: Pick<RecurringExpense, "amount" | "frequency">): number {
  return mulMoney(r.amount, PER_MONTH[r.frequency ?? "monthly"] ?? 1);
}

/**
 * What the active rules add up to per month.
 *
 * The You page used to sum the raw amounts, so a ₹12,000 yearly insurance
 * premium was reported as ₹12,000 *a month* beside the budget it is meant
 * to be read against.
 */
export function committedPerMonth(rules: readonly RecurringExpense[]): number {
  return sumMoney(rules.filter((r) => r.active).map(monthlyEquivalent));
}

/**
 * A non-monthly rule with no start date has no schedule.
 *
 * `getRecurringOccurrenceDays` anchors such a rule to whichever month it is
 * asked about, so a quarterly or yearly rule saved by the old manager —
 * which wrote `createdAt: 0` — matched every month, and the auto-logger
 * logged it every month.
 */
export function isFloating(r: Pick<RecurringExpense, "createdAt" | "frequency">): boolean {
  return !(r.createdAt > 0) && (r.frequency ?? "monthly") !== "monthly";
}

/** The next date the rule falls on, today included. Null if paused or unscheduled. */
export function nextOccurrence(r: RecurringExpense, now: Date = new Date()): Date | null {
  if (!r.active || isFloating(r)) return null;
  for (let i = 0; i < 14; i++) {
    const at = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const month = at.getMonth() + 1;
    const year = at.getFullYear();
    for (const day of getRecurringOccurrenceDays(r, month, year)) {
      if (i === 0 && day < now.getDate()) continue;
      return new Date(year, month - 1, day);
    }
  }
  return null;
}

/**
 * The fields that place a rule on the calendar, from what the form asked.
 *
 * Monthly asks for a day of the month. Everything else asks for the date of
 * the next one, because "every 3 months" means nothing until you know which
 * three: that date becomes the anchor the schedule is counted from.
 */
export function schedule(
  frequency: RecurringFrequency,
  when: { day: number } | { date: Date },
  keepCreatedAt?: number,
): Pick<RecurringExpense, "day" | "createdAt"> {
  if (frequency === "monthly" && "day" in when) {
    return { day: when.day, createdAt: keepCreatedAt && keepCreatedAt > 0 ? keepCreatedAt : Date.now() };
  }
  const date = "date" in when ? when.date : new Date();
  // Noon, so no timezone or DST shift can move the anchor onto another day.
  const anchor = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  return { day: anchor.getDate(), createdAt: anchor.getTime() };
}
