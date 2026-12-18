import type { CategoryMeta, RecurringExpense, RecurringFrequency } from "@/types";
import { MAX_ENTRY_AMOUNT } from "@/lib/entryLimits";
import { categoryLabel } from "@/lib/categories";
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

export const FREQUENCIES: RecurringFrequency[] = ["monthly", "weekly", "bi-weekly", "quarterly", "annual"];
export const FREQUENCY_SHORT: Record<RecurringFrequency, string> = { monthly: "MONTH", weekly: "WEEK", "bi-weekly": "2 WK", quarterly: "3 MO", annual: "YEAR" };
const MAX_REMARK = 255;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Today", "Tomorrow", "In 3 days", or "12 Mar". */
export function shortDate(d: Date, now = new Date()): string {
  const days = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 7) return `In ${days} days`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface RuleInput {
  remark: string;
  amount: string;
  category: string;
  frequency: RecurringFrequency;
  day: string;
  date: string;
  active: boolean;
}

/**
 * The one place a repeating payment is validated and built: the You screen
 * and the Finish setting up card both use it. The category must be one the
 * person has, except that an existing rule may keep a hidden one.
 */
export function buildRecurringRule(
  input: RuleInput,
  ctx: { rule: RecurringExpense | null; categories: readonly CategoryMeta[]; uuid?: () => string },
): { rule: RecurringExpense } | { error: string } {
  const value = Number(input.amount);
  if (!Number.isFinite(value) || value <= 0) return { error: "Enter how much it is." };
  if (value > MAX_ENTRY_AMOUNT) return { error: "That is more than one entry can hold." };
  const known = ctx.categories.some((c) => c.id === input.category) || (!!ctx.rule && ctx.rule.category === input.category);
  if (!known) return { error: ctx.categories.length === 0 ? "Add a category first." : "Pick a category." };
  let when: { day: number } | { date: Date };
  if (input.frequency === "monthly") {
    const d = Number(input.day);
    if (!Number.isInteger(d) || d < 1 || d > 31) return { error: "Pick a day between 1 and 31." };
    when = { day: d };
  } else {
    const [y, m, dd] = input.date.split("-").map(Number);
    const picked = new Date(y, (m ?? 1) - 1, dd ?? 1);
    if (!y || Number.isNaN(picked.getTime())) return { error: "Pick the date of the next one." };
    when = { date: picked };
  }
  const label = ctx.categories.find((c) => c.id === input.category)?.label ?? categoryLabel(input.category);
  return {
    rule: {
      id: ctx.rule?.id ?? (ctx.uuid ?? (() => crypto.randomUUID()))(),
      category: input.category,
      amount: value,
      remark: input.remark.trim().slice(0, MAX_REMARK) || label,
      frequency: input.frequency,
      active: input.active,
      ...schedule(input.frequency, when, ctx.rule?.frequency === "monthly" ? ctx.rule.createdAt : undefined),
    },
  };
}
