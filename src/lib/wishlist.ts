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

import type { WishItem } from "@/types";
import { canAfford, type AffordAnswer, type AffordInput } from "./affordability";
import { fromMinor, subMoney, sumMoney, toMinor } from "./money";
import { keyWords } from "./wishSavings";
import { fallbackCategory } from "./categories";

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
  // With Today's own figures the rows say what Today would show after it:
  // the same "left today" and the same "tomorrow" as the Today screen.
  if (a.leftToday !== undefined && a.leftTodayAfter !== undefined && a.tomorrowAfter !== undefined && remainingDays > 0 && fold !== "over") {
    const tomorrow: [string, string] = ["From tomorrow", `${money(a.tomorrowAfter)} a day`];
    if (fold === "go") {
      return {
        stamp: "GO AHEAD",
        sentence: "Today can hold this without noticing.",
        rows: [["Left today after this", money(a.leftTodayAfter)], tomorrow],
      };
    }
    return {
      stamp: "NOT YET",
      sentence:
        a.leftToday > 0
          ? `It's ${money(-a.leftTodayAfter)} more than today's ${money(a.leftToday)}.`
          : "Today's number is already spent.",
      rows: [tomorrow, when ?? ["Left today", money(Math.max(0, a.leftToday))]],
    };
  }
  if (fold === "go") {
    return {
      stamp: "GO AHEAD",
      sentence: "Today can hold this without noticing.",
      rows: [left, [a.paceIsNumber ? "Your number today" : "Your usual pace", `${money(Math.round(a.usualPerDay))} a day`]],
    };
  }
  if (fold === "wait") {
    return {
      stamp: "NOT YET",
      sentence: "It fits, but it takes the rest of the month with it.",
      rows: [left, when ?? [a.paceIsNumber ? "Your number today" : "Your usual pace", `${money(Math.round(a.usualPerDay))} a day`]],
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
  if (item.category && categoryIds.includes(item.category)) return item.category;
  return categoryIds.includes("shopping") || categoryIds.length === 0 ? "shopping" : fallbackCategory(categoryIds);
}

/** The key that says "told about this wish this month" — on Today and in a push alike. */
export function wishMonthKey(id: string, month: number, year: number): string {
  return `${id}@${year}-${String(month).padStart(2, "0")}`;
}

/**
 * The first wish that fits today and hasn't been shown this month, if any.
 */
export function wishToShow(verdicts: readonly WishVerdict[], shown: ReadonlySet<string>, month: number, year: number): WishVerdict | null {
  return verdicts.find((v) => v.fold === "go" && !shown.has(wishMonthKey(v.item.id, month, year))) ?? null;
}

/**
 * Is what "Should I?" is asking about already on the wishlist? Only by a
 * word the note shares with a name ("sony camera" finds "Camera"); the
 * price alone is never taken as a match.
 */
export function findOnWishlist(items: readonly WishItem[], name: string): WishItem | null {
  const said = new Set(keyWords(name));
  if (!said.size) return null;
  return items.find((i) => keyWords(i.name).some((w) => said.has(w))) ?? null;
}
