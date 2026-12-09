/**
 * Bringing back recurring payments and categories from the entries that
 * used them.
 *
 * Settings live in the account, not in the entries — so when settings were
 * overwritten (Dec 2026: a reinstall pushed empty defaults over an account),
 * recurring rules and custom categories vanished while every entry that
 * used them stayed. Those entries remember enough to rebuild them:
 *
 *  - an automatic recurring entry carries its rule's id, category, amount,
 *    note and day (useRecurringExpenses logs them that way);
 *  - a custom category's id is its name plus a short suffix
 *    ("pet-care-k3f9", from categoryId()), so the name comes back; the
 *    colour does not, and is given a fresh swatch.
 *
 * Pure functions: the screens decide whether to offer them.
 */

import type { CategoryMeta, Expense, RecurringExpense, RecurringFrequency } from "@/types";
import { DEFAULT_CATEGORIES_META } from "@/lib/categories";
import { CATEGORY_SWATCHES } from "@/lib/categorySwatches";
import { subMoney } from "@/lib/money";

const ord = (e: Pick<Expense, "year" | "month" | "day">) => e.year * 10_000 + e.month * 100 + e.day;
const monthIndex = (e: Pick<Expense, "year" | "month">) => e.year * 12 + (e.month - 1);

function inferFrequency(entries: Expense[]): RecurringFrequency {
  const perMonth = new Map<number, number>();
  for (const e of entries) perMonth.set(monthIndex(e), (perMonth.get(monthIndex(e)) ?? 0) + 1);
  const most = Math.max(...perMonth.values());
  if (most >= 4) return "weekly";
  if (most >= 2) return "bi-weekly";
  const months = [...perMonth.keys()].sort((a, b) => a - b);
  if (months.length >= 2) {
    const gaps = months.slice(1).map((m, i) => m - months[i]);
    const typical = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    if (typical >= 11) return "annual";
    if (typical >= 3) return "quarterly";
  }
  return "monthly";
}

/** Recurring rules that entries point to but the settings no longer have. */
export function lostRecurring(
  expenses: readonly Expense[],
  rules: readonly RecurringExpense[],
  now = new Date(),
): RecurringExpense[] {
  const known = new Set(rules.map((r) => r.id));
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) {
    if (e.deletedAt || !e.isRecurring || !e.recurringId || known.has(e.recurringId)) continue;
    const g = groups.get(e.recurringId) ?? [];
    g.push(e);
    groups.set(e.recurringId, g);
  }
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  const out: RecurringExpense[] = [];
  for (const [id, entries] of groups) {
    entries.sort((a, b) => ord(a) - ord(b) || (a.updatedAt ?? 0) - (b.updatedAt ?? 0));
    const latest = entries[entries.length - 1];
    out.push({
      id,
      category: latest.category,
      amount: latest.amount,
      // A rule for the 31st logs on the 30th in a 30-day month: the
      // largest day seen is the one the rule asked for.
      day: Math.max(...entries.map((e) => e.day)),
      remark: latest.remark ?? "",
      frequency: inferFrequency(entries),
      // Still running if it logged this month or last.
      active: thisMonth - monthIndex(latest) <= 1,
      createdAt: Math.min(...entries.map((e) => e.createdAt || Date.now())),
    });
  }
  // One already added again by hand (new id, same payment) is not lost:
  // bringing it back would count and log the payment twice.
  return out.filter((r) => !rules.some((k) => sameRule(k, r))).sort((a, b) => a.day - b.day);
}

/** Whether two rules describe the same payment, whatever their ids. */
export function sameRule(a: RecurringExpense, b: RecurringExpense): boolean {
  if (a.id === b.id) return true;
  if ((a.frequency ?? "monthly") !== (b.frequency ?? "monthly") || subMoney(a.amount, b.amount) !== 0) return false;
  const na = (a.remark ?? "").trim().toLowerCase();
  const nb = (b.remark ?? "").trim().toLowerCase();
  if (na && nb) return na === nb;
  return a.category === b.category && a.day === b.day;
}

/** Rules with one id, each kept once — the first copy wins. */
export function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
}

export type DuplicateGroup = {
  /** The copy to keep: the one past entries point to, else the oldest. */
  keep: RecurringExpense;
  extras: RecurringExpense[];
  /** Entries this month that came from the extras — logged twice. */
  extraEntriesThisMonth: number;
};

/**
 * The same payment saved more than once (say, added again by hand and then
 * brought back from entries). Each copy counts in the monthly total and logs
 * its own entry, so one payment costs double. Paused copies are left alone.
 */
export function duplicateRules(
  rules: readonly RecurringExpense[],
  expenses: readonly Expense[],
  now = new Date(),
): DuplicateGroup[] {
  const uses = new Map<string, number>();
  const thisMonth = new Map<string, number>();
  for (const e of expenses) {
    if (e.deletedAt || !e.recurringId) continue;
    uses.set(e.recurringId, (uses.get(e.recurringId) ?? 0) + 1);
    if (e.year === now.getFullYear() && e.month === now.getMonth() + 1) thisMonth.set(e.recurringId, (thisMonth.get(e.recurringId) ?? 0) + 1);
  }
  const active = uniqueById(rules).filter((r) => r.active);
  const placed = new Set<string>();
  const out: DuplicateGroup[] = [];
  for (const r of active) {
    if (placed.has(r.id)) continue;
    const group = active.filter((o) => !placed.has(o.id) && sameRule(r, o));
    if (group.length < 2) continue;
    for (const g of group) placed.add(g.id);
    const [keep, ...extras] = [...group].sort(
      (a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || (a.createdAt || Infinity) - (b.createdAt || Infinity),
    );
    // Only count a double log when the kept copy logged this month too.
    const extraEntriesThisMonth = (thisMonth.get(keep.id) ?? 0) > 0 ? extras.reduce((n, x) => n + (thisMonth.get(x.id) ?? 0), 0) : 0;
    out.push({ keep, extras, extraEntriesThisMonth });
  }
  return out;
}

/** "pet-care-k3f9" → "Pet care". Ids not made by categoryId() fall back to themselves, tidied. */
export function labelFromCategoryId(id: string): string {
  const words = id.replace(/-[a-z0-9]{4}$/, "").replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Category";
}

/** Categories that entries use but the settings no longer define. */
export function lostCategories(
  expenses: readonly Expense[],
  custom: readonly CategoryMeta[],
): CategoryMeta[] {
  const known = new Set([...DEFAULT_CATEGORIES_META.map((c) => c.id as string), ...custom.map((c) => c.id as string)]);
  const used = new Map<string, number>();
  for (const e of expenses) {
    if (e.deletedAt || known.has(e.category)) continue;
    used.set(e.category, (used.get(e.category) ?? 0) + 1);
  }
  const taken = new Set(custom.map((c) => c.color.toLowerCase()));
  let i = 0;
  return [...used.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => {
      const swatch = (CATEGORY_SWATCHES.find((s) => !taken.has(s.hex.toLowerCase())) ?? CATEGORY_SWATCHES[i++ % CATEGORY_SWATCHES.length]).hex;
      taken.add(swatch.toLowerCase());
      return { id, label: labelFromCategoryId(id), color: swatch, bgColor: `${swatch}20`, icon: "Tag" };
    });
}
