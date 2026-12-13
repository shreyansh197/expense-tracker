/**
 * How a month closed, for the card that is shown — and shared — once it has.
 *
 * Two shapes only. The month held (spent no more than its budget), or it
 * didn't. Either way the card says it in one sentence and backs it with one
 * figure, then one fact that makes the figure mean something: how many
 * months in a row have held, or which week did most of the damage.
 */

import type { Expense } from "@/types";
import { getDaySummaries, getEvenDailyShare } from "./dayLedger";
import { subMoney, sumMoney } from "./money";

export interface MonthTotals {
  month: number;
  year: number;
  budget: number;
  spent: number;
  count: number;
}

export interface MonthClose {
  month: number;
  year: number;
  /** "December". */
  name: string;
  budget: number;
  spent: number;
  /** budget − spent: positive spare, negative over. */
  diff: number;
  held: boolean;
  daysInMonth: number;
  /** Days that stayed within the even daily share, logged or not. */
  daysInside: number;
  /** Months in a row, ending with this one, that held. 0 when it didn't. */
  heldRun: number;
  /** For a month that got away: the first day of its most expensive week. */
  worstWeekStart: number | null;
  /** That week's share of the month's spending, 0–1. */
  worstWeekShare: number;
}

function daysIn(month: number, year: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * The seven days in a row that cost the most, by their first day.
 * Null when the month had nothing in it.
 */
export function worstWeek(expenses: readonly Expense[], month: number, year: number): { start: number; total: number } | null {
  const n = daysIn(month, year);
  const byDay = Array.from({ length: n }, () => [] as number[]);
  for (const e of expenses) {
    if (e.deletedAt || e.month !== month || e.year !== year || e.day < 1 || e.day > n) continue;
    byDay[e.day - 1].push(e.amount);
  }
  const daily = byDay.map((list) => sumMoney(list));
  if (daily.every((d) => d === 0)) return null;
  const span = Math.min(7, n);
  let best = { start: 1, total: -1 };
  for (let s = 0; s + span <= n; s++) {
    const total = sumMoney(daily.slice(s, s + span));
    if (total > best.total) best = { start: s + 1, total };
  }
  return best;
}

/**
 * @param months every month the caller knows, this one included; only the
 *   ones before it are read, for the run of months that held.
 */
export function closeMonth(
  expenses: readonly Expense[],
  target: MonthTotals,
  months: readonly MonthTotals[] = [],
): MonthClose {
  const { month, year, budget, spent } = target;
  const n = daysIn(month, year);
  const diff = subMoney(budget, spent);
  const held = budget > 0 && diff >= 0;
  const share = getEvenDailyShare(budget, n);
  const days = getDaySummaries(expenses as Expense[], month, year, share);
  const daysInside = days.filter((d) => !d.over).length;

  let heldRun = 0;
  if (held) {
    heldRun = 1;
    const index = new Map(months.map((m) => [m.year * 12 + m.month, m]));
    for (let k = year * 12 + month - 1; ; k--) {
      const m = index.get(k);
      if (!m || m.count === 0 || m.budget <= 0 || m.spent > m.budget) break;
      heldRun++;
    }
  }

  const week = held ? null : worstWeek(expenses, month, year);
  return {
    month,
    year,
    name: new Date(year, month - 1, 1).toLocaleString("en", { month: "long" }),
    budget,
    spent,
    diff,
    held,
    daysInMonth: n,
    daysInside,
    heldRun,
    worstWeekStart: week ? week.start : null,
    worstWeekShare: week && spent > 0 ? week.total / spent : 0,
  };
}

/** 1st, 2nd, 3rd, 11th, 22nd. */
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

const RUN_WORDS = ["", "", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];

/** The line under the big figure. */
export function closeLine(c: MonthClose): string {
  if (c.held) {
    if (c.heldRun >= 2) {
      const word = RUN_WORDS[c.heldRun] ?? `${ordinal(c.heldRun)}`;
      return `spare, and the ${word} month running`;
    }
    return "spare, kept";
  }
  if (c.worstWeekStart && c.worstWeekShare >= 0.4) return "over, mostly across one week";
  return "over, spread across the month";
}

export type DayDot = "under" | "over" | "none";

export interface MonthCardData {
  close: MonthClose;
  /** One per day: inside the day's share, over it, or nothing logged. */
  days: DayDot[];
  /** The year of the first entry in the ledger. */
  since: number;
}

/**
 * Everything the month card needs from the whole ledger.
 * `budgetFor` resolves any month's budget the way the rest of the app does.
 */
export function monthCardData(
  all: readonly Expense[],
  month: number,
  year: number,
  budgetFor: (month: number, year: number) => number,
): MonthCardData {
  const live = all.filter((e) => !e.deletedAt);
  const byKey = new Map<number, Expense[]>();
  let since = year;
  for (const e of live) {
    const k = e.year * 12 + e.month;
    const list = byKey.get(k);
    if (list) list.push(e);
    else byKey.set(k, [e]);
    if (e.year < since) since = e.year;
  }
  const totals: MonthTotals[] = [...byKey.entries()].map(([k, list]) => {
    const m = ((k - 1) % 12) + 1;
    const y = Math.floor((k - 1) / 12);
    return { month: m, year: y, budget: budgetFor(m, y), spent: sumMoney(list.map((e) => e.amount)), count: list.length };
  });
  const own = byKey.get(year * 12 + month) ?? [];
  const target = totals.find((t) => t.month === month && t.year === year) ?? { month, year, budget: budgetFor(month, year), spent: 0, count: 0 };
  const close = closeMonth(own, target, totals);
  const share = getEvenDailyShare(target.budget, close.daysInMonth);
  const days: DayDot[] = getDaySummaries(own, month, year, share).map((d) => (d.count === 0 ? "none" : d.over ? "over" : "under"));
  return { close, days, since };
}
