/**
 * Had to, or chose to.
 *
 * Every rupee of a month falls on one side. Rent, groceries and the bills are
 * "had to": the month would have asked for them whatever the person did.
 * Eating out, shopping and subscriptions are "chose to": the part of the
 * month that was theirs to decide. Neither side is wrong; the point is to
 * see how big the second one is.
 *
 * The split is by category, so a person can move a category across by
 * holding it, and every past month re-reads the same way.
 */

import type { CategoryId, Expense, RecurringExpense } from "@/types";
import { sumMoney, subMoney } from "./money";

/** The built-in categories that start on the "had to" side. */
export const DEFAULT_ESSENTIALS: readonly CategoryId[] = [
  "groceries",
  "transport",
  "internet",
  "credit-card",
  "sip-nps",
];

/**
 * Categories that stay "chose to" even when a recurring rule pays into them.
 * A subscription repeats, but it is still a choice renewed every month.
 */
const NEVER_ASSUMED_ESSENTIAL: readonly CategoryId[] = ["subscriptions", "eat-out", "shopping"];

/**
 * The categories on the "had to" side.
 *
 * Until the person moves something themselves (`saved` is null or
 * undefined), it is the defaults plus every category a fixed cost pays into,
 * so a "Rent" or "EMI" category made at first run lands where anyone would
 * put it. Once they have moved one, their list is the list.
 */
export function effectiveEssentials(
  saved: readonly CategoryId[] | null | undefined,
  recurring: readonly Pick<RecurringExpense, "category" | "active">[] = [],
): Set<CategoryId> {
  if (Array.isArray(saved)) return new Set(saved);
  const out = new Set<CategoryId>(DEFAULT_ESSENTIALS);
  for (const r of recurring) {
    if (r.active && !NEVER_ASSUMED_ESSENTIAL.includes(r.category)) out.add(r.category);
  }
  return out;
}

/** The list after moving one category to the other side. */
export function toggleEssential(current: ReadonlySet<CategoryId>, category: CategoryId): CategoryId[] {
  const next = new Set(current);
  if (next.has(category)) next.delete(category);
  else next.add(category);
  return [...next].sort();
}

export interface SideCategory {
  category: CategoryId;
  total: number;
}

export interface HadChose {
  total: number;
  hadTo: number;
  choseTo: number;
  /** choseTo ÷ total, 0–1; 0 for an empty month. */
  choseShare: number;
  /** Each side's categories, biggest first. */
  had: SideCategory[];
  chose: SideCategory[];
}

function byCategory(list: readonly Expense[]): SideCategory[] {
  const map = new Map<CategoryId, number[]>();
  for (const e of list) {
    const bucket = map.get(e.category);
    if (bucket) bucket.push(e.amount);
    else map.set(e.category, [e.amount]);
  }
  return [...map.entries()]
    .map(([category, amounts]) => ({ category, total: sumMoney(amounts) }))
    .sort((a, b) => b.total - a.total);
}

/** Split one month's spending into the two sides. */
export function splitHadChose(
  expenses: readonly Expense[],
  month: number,
  year: number,
  essentials: ReadonlySet<CategoryId>,
): HadChose {
  const live = expenses.filter((e) => !e.deletedAt && e.month === month && e.year === year);
  const had = live.filter((e) => essentials.has(e.category));
  const chose = live.filter((e) => !essentials.has(e.category));
  const total = sumMoney(live.map((e) => e.amount));
  const hadTo = sumMoney(had.map((e) => e.amount));
  const choseTo = subMoney(total, hadTo);
  return {
    total,
    hadTo,
    choseTo,
    choseShare: total > 0 ? choseTo / total : 0,
    had: byCategory(had),
    chose: byCategory(chose),
  };
}

/**
 * "Just under a third", "about half": a share in words a person would say.
 * Fractions read faster than percentages on a phone, and nobody needs to
 * know it was 31.4%.
 */
export function shareInWords(share: number): string {
  if (!(share > 0)) return "none";
  if (share >= 0.97) return "nearly all";
  const marks: [number, string][] = [
    [1 / 10, "a tenth"],
    [1 / 5, "a fifth"],
    [1 / 4, "a quarter"],
    [1 / 3, "a third"],
    [1 / 2, "half"],
    [2 / 3, "two thirds"],
    [3 / 4, "three quarters"],
  ];
  let best = marks[0];
  for (const m of marks) if (Math.abs(share - m[0]) < Math.abs(share - best[0])) best = m;
  const gap = share - best[0];
  if (Math.abs(gap) < 0.015) return best[1];
  if (gap < 0 && gap > -0.06) return `just under ${best[1]}`;
  if (gap > 0 && gap < 0.06) return `just over ${best[1]}`;
  return `about ${best[1]}`;
}
