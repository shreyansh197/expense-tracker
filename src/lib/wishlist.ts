/**
 * The wishlist: things a person would like, each answered against the month.
 *
 * Every item gets one of three folds, and it is the same three a month gets:
 *
 *   go   — today can hold it without noticing        (the crane)
 *   wait — it fits, but it takes too much of the month (the plane)
 *   over — there is not that much room this month     (the crumple)
 *
 * and, when waiting is what the numbers support, the month it stops costing
 * the month anything. Nothing here is stored but the item itself: the answer
 * is worked out fresh from the month every time, so dates move on their own.
 */

import type { Expense, RecurringExpense, WishItem } from "@/types";
import { canAfford, type AffordAnswer, type AffordInput } from "./affordability";
import { fromMinor, subMoney, sumMoney, toMinor, type Money } from "./money";

export type Fold = "go" | "wait" | "over";

export interface WishVerdict {
  item: WishItem;
  fold: Fold;
  answer: AffordAnswer;
}

export type MonthContext = Omit<AffordInput, "amount">;

export function foldFor(answer: AffordAnswer): Fold {
  return answer.verdict === "comfortable" ? "go" : answer.verdict === "tight" ? "wait" : "over";
}

export function judgeWish(item: WishItem, ctx: MonthContext): WishVerdict {
  const answer = canAfford({ ...ctx, amount: item.amount });
  return { item, fold: foldFor(answer), answer };
}

const FOLD_ORDER: Record<Fold, number> = { go: 0, wait: 1, over: 2 };

/** Yours today first, then the nearest date, then the oldest wish. */
export function sortVerdicts(list: readonly WishVerdict[]): WishVerdict[] {
  const when = (v: WishVerdict) =>
    v.answer.affordableFrom ? v.answer.affordableFrom.year * 12 + v.answer.affordableFrom.month : Infinity;
  return [...list].sort(
    (a, b) =>
      FOLD_ORDER[a.fold] - FOLD_ORDER[b.fold] || when(a) - when(b) || a.item.addedAt - b.item.addedAt,
  );
}

/**
 * What an ordinary month leaves over, from past months that were actually
 * logged. Months with nothing in them say nothing about the person and are
 * skipped; with no usable month at all the answer is undefined, and the
 * affordability check falls back to this month's own projection.
 */
export function typicalMonthlySurplus(
  months: readonly { budget: number; total: number; count: number }[],
): number | undefined {
  const used = months.filter((m) => m.count > 0 && m.budget > 0);
  if (used.length === 0) return undefined;
  const diffs = used.map((m) => subMoney(m.budget, m.total));
  // Mean of the months; a single blow-out month is real money, so no trimming.
  return Math.round(sumMoney(diffs) / diffs.length);
}

/** A trimmed, safe item from what the person typed. Null when it is not one. */
export function makeWish(
  name: string,
  amount: number,
  id: string,
  now: number,
  category?: string,
): WishItem | null {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!clean || !Number.isFinite(amount) || amount < 0.01 || amount > 10_000_000) return null;
  return { id, name: clean, amount: fromMinor(toMinor(amount)), addedAt: now, ...(category ? { category } : {}) };
}

/** "February", or "February 2028" when it is not this year or next January. */
export function monthName(at: { month: number; year: number }, now: Date = new Date()): string {
  const name = new Date(at.year, at.month - 1, 1).toLocaleString("en", { month: "long" });
  const monthsAway = (at.year - now.getFullYear()) * 12 + (at.month - (now.getMonth() + 1));
  return monthsAway > 0 && monthsAway < 12 ? name : `${name} ${at.year}`;
}

export interface VerdictWords {
  stamp: string;
  sentence: string;
  rows: [string, string][];
}

/**
 * What the answer says, in the app's voice: one stamp, one sentence, two
 * numbers. Kept here, beside the arithmetic, so the log form and the
 * wishlist can never word the same answer two ways.
 */
export function verdictWords(
  fold: Fold,
  a: AffordAnswer,
  money: (n: number) => string,
  remainingDays: number,
  now: Date = new Date(),
): VerdictWords {
  const left: [string, string] =
    remainingDays > 0
      ? ["You would be left with", `${money(Math.max(0, Math.floor(a.freePerDayAfter)))} a day`]
      : ["You would have left", money(Math.max(0, a.headroomAfter))];
  const when: [string, string] | null = a.affordableFrom ? ["Comfortable from", monthName(a.affordableFrom, now)] : null;
  if (fold === "go") {
    return {
      stamp: "GO AHEAD",
      sentence: "Today can hold this without noticing.",
      rows: [left, ["Your usual pace", `${money(Math.round(a.usualPerDay))} a day`]],
    };
  }
  if (fold === "wait") {
    return {
      stamp: "NOT YET",
      sentence: "It fits, but it takes the rest of the month with it.",
      rows: [left, when ?? ["Your usual pace", `${money(Math.round(a.usualPerDay))} a day`]],
    };
  }
  return {
    stamp: "NO ROOM",
    sentence: a.overBy > 0 ? `It would put the month ${money(a.overBy)} over.` : "There isn't this much room left this month.",
    rows: [
      ["Room left this month", money(a.headroom)],
      when ?? ["Comfortable from", "not yet — recent months have left nothing over"],
    ],
  };
}

/** Where a bought wish is logged: its own category if it still exists, else Shopping. */
export function wishCategory(item: WishItem, categoryIds: readonly string[]): string {
  return item.category && categoryIds.includes(item.category) ? item.category : "shopping";
}

/** The key that says "told about this wish this month" — on Today and in a push alike. */
export function wishMonthKey(id: string, month: number, year: number): string {
  return `${id}@${year}-${String(month).padStart(2, "0")}`;
}

/**
 * The first wish that fits today and hasn't been shown this month, if any.
 * Wishes being saved up for are left out: they arrive when they are paid
 * for, not when the month could stretch to them.
 */
export function wishToShow(verdicts: readonly WishVerdict[], shown: ReadonlySet<string>, month: number, year: number): WishVerdict | null {
  return verdicts.find((v) => v.fold === "go" && !v.item.plan && !shown.has(wishMonthKey(v.item.id, month, year))) ?? null;
}

// ── Putting money by ────────────────────────────────────────────────

/** How long someone can choose to save over. */
export const PLAN_MONTHS = [1, 2, 3, 4, 6] as const;

/** What has been put by for a wish: the sum of its plan's logged entries. */
export function savedFor(item: WishItem, expenses: readonly Expense[]): number {
  const id = item.plan?.recurringId;
  if (!id) return 0;
  return sumMoney(expenses.filter((e) => e.recurringId === id && !e.deletedAt).map((e) => e.amount));
}

/** Each month's share for what is left, rounded up to a round ten, never more than what is left. */
export function monthlyShare(rest: number, months: number): number {
  if (rest <= 0) return 0;
  const tens = Math.ceil(toMinor(rest) / Math.max(1, months) / 1000) * 1000;
  return fromMinor(Math.min(tens, toMinor(rest)) as Money);
}

export interface PlanChoice {
  months: number;
  perMonth: number;
  /** The month the last share goes by — when it is paid for. */
  by: { month: number; year: number };
}

/** The ways to save up for what is still left on a wish, starting this month. */
export function planChoices(rest: number, now: Date = new Date()): PlanChoice[] {
  return PLAN_MONTHS.map((months) => {
    const perMonth = monthlyShare(rest, months);
    const needed = Math.ceil(toMinor(rest) / Math.max(1, toMinor(perMonth)));
    const d = new Date(now.getFullYear(), now.getMonth() + needed - 1, 1);
    return { months, perMonth, by: { month: d.getMonth() + 1, year: d.getFullYear() } };
  }).filter((c, i, all) => c.perMonth > 0 && all.findIndex((x) => x.perMonth === c.perMonth) === i);
}

/** The repeating payment that puts a wish's share by each month, from today's date. */
export function planPayment(item: WishItem, perMonth: number, id: string, categoryIds: readonly string[], now: Date = new Date()): RecurringExpense {
  return {
    id,
    category: wishCategory(item, categoryIds),
    amount: perMonth,
    day: Math.min(now.getDate(), 28),
    remark: `Put by · ${item.name}`,
    frequency: "monthly",
    active: true,
    createdAt: now.getTime(),
  };
}

export interface PlanState {
  saved: number;
  rest: number;
  paid: boolean;
  /** Paused: the monthly share was stopped before it was paid for. */
  paused: boolean;
  /** Shares still to go at the current amount. */
  sharesLeft: number;
}

export function planState(item: WishItem, saved: number, payment: RecurringExpense | undefined): PlanState {
  const rest = Math.max(0, subMoney(item.amount, saved));
  const paid = rest <= 0;
  const per = payment?.amount ?? item.plan?.perMonth ?? 0;
  return {
    saved,
    rest,
    paid,
    paused: !paid && !!item.plan && !(payment?.active ?? false),
    sharesLeft: paid || per <= 0 ? 0 : Math.ceil(toMinor(rest) / toMinor(per)),
  };
}

/**
 * Keeps a plan's repeating payment honest as shares are logged: the last
 * share is only what is left (no rounding overshoot), and once it is paid
 * for the payment stops. Null when nothing needs changing.
 */
export function tendPlan(item: WishItem, saved: number, payment: RecurringExpense | undefined): Partial<RecurringExpense> | null {
  if (!item.plan || !payment) return null;
  const rest = Math.max(0, subMoney(item.amount, saved));
  if (rest <= 0) return payment.active ? { active: false } : null;
  if (payment.active && rest < payment.amount) return { amount: rest };
  return null;
}

/** Names compared the way a person would: case, spacing and punctuation aside. */
function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return norm(a) !== "" && norm(a) === norm(b);
}

/**
 * Is what "Should I?" is asking about already on the wishlist? By name
 * when one was typed; otherwise an item at the same price (to the rupee)
 * is offered as a guess — "is it this?" — never assumed.
 */
export function findOnWishlist(
  items: readonly WishItem[],
  name: string,
  amount: number,
): { item: WishItem; sure: boolean } | null {
  const byName = name.trim() ? items.find((i) => sameName(i.name, name)) : undefined;
  if (byName) return { item: byName, sure: true };
  const byPrice = items.find((i) => toMinor(i.amount) === toMinor(amount));
  return byPrice ? { item: byPrice, sure: false } : null;
}
