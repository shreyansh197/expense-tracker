/**
 * Settings that put themselves right.
 *
 * A reinstall once overwrote an account's settings with empty defaults
 * (Dec 2026). Entries survived, and they remember enough to rebuild what
 * was lost; and where a payment was then added again by hand as well, it
 * ended up saved twice — counted twice, logged twice. None of that is a
 * decision for the person to make, so the app makes it:
 *
 *  - a recurring payment entries still point to, logged this month or last,
 *    comes back (older ones had stopped anyway);
 *  - a custom category entries are still filed under comes back, named
 *    from its id;
 *  - the same payment saved twice keeps one copy — the one past entries
 *    point to — and this month's extra entry from the other goes.
 *
 * What was deleted on purpose stays deleted: deleting records the id in
 * `dismissedRecurringSuggestions` (synced to every device) as
 * "deleted:recurring:<id>" or "deleted:category:<id>", and repair skips those.
 *
 * Pure: plans the repair; useSettingsRepair applies it.
 */

import type { CategoryMeta, Expense, RecurringExpense, UserSettings } from "@/types";
import { duplicateRules, lostCategories, lostRecurring, uniqueById } from "@/lib/settingsRecovery";

const PREFIX = "deleted:";
const CUSTOM_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{4}$/;
type Kind = "recurring" | "category";

/** The deleted-on-purpose list, with this id added. */
export function withTombstone(list: readonly string[] | undefined, kind: Kind, id: string): string[] {
  const key = `${PREFIX}${kind}:${id}`;
  const out = [...(list ?? [])];
  if (!out.includes(key)) out.push(key);
  return out;
}

function tombstones(list: readonly string[] | undefined, kind: Kind): Set<string> {
  const head = `${PREFIX}${kind}:`;
  return new Set((list ?? []).filter((k) => typeof k === "string" && k.startsWith(head)).map((k) => k.slice(head.length)));
}

export type RepairPlan = {
  patch: Partial<Pick<UserSettings, "recurringExpenses" | "customCategories" | "categories" | "dismissedRecurringSuggestions">>;
  /** Entries logged a second time this month by a duplicate copy. */
  deleteEntryIds: string[];
  restoredRules: RecurringExpense[];
  restoredCategories: CategoryMeta[];
  merged: RecurringExpense[];
};

export function planRepair(
  settings: Pick<UserSettings, "recurringExpenses" | "customCategories" | "categories" | "dismissedRecurringSuggestions">,
  expenses: readonly Expense[],
  now = new Date(),
): RepairPlan | null {
  const gone = tombstones(settings.dismissedRecurringSuggestions, "recurring");
  const goneCats = tombstones(settings.dismissedRecurringSuggestions, "category");
  const before = settings.recurringExpenses ?? [];
  let rules = uniqueById(before);

  // Same payment twice: keep the copy history points to.
  const merged: RecurringExpense[] = [];
  const deleteEntryIds: string[] = [];
  let deleted = settings.dismissedRecurringSuggestions ?? [];
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  for (const g of duplicateRules(rules, expenses, now)) {
    const extra = new Set(g.extras.map((x) => x.id));
    // Its entries still point to it — without this it would come straight back.
    // Recorded too, so no other phone restores it from older entries.
    for (const id of extra) {
      gone.add(id);
      deleted = withTombstone(deleted, "recurring", id);
    }
    rules = rules.filter((r) => !extra.has(r.id));
    merged.push(g.keep);
    if (g.extraEntriesThisMonth > 0) {
      for (const e of expenses) {
        if (!e.deletedAt && e.recurringId && extra.has(e.recurringId) && e.year === y && e.month === m) deleteEntryIds.push(e.id);
      }
    }
  }

  // Lost, still running, not deleted on purpose, not already re-added.
  const restoredRules = lostRecurring(expenses, rules, now).filter((r) => r.active && !gone.has(r.id));
  rules = [...rules, ...restoredRules];

  const custom = settings.customCategories ?? [];
  // Only ids in the shape categoryId() makes ("pet-care-k3f9") are custom
  // categories; anything else is not ours to invent.
  const restoredCategories = lostCategories(expenses, custom).filter((c) => !goneCats.has(c.id) && CUSTOM_ID.test(c.id));

  const patch: RepairPlan["patch"] = {};
  if (rules.length !== before.length || merged.length > 0 || restoredRules.length > 0) patch.recurringExpenses = rules;
  if (merged.length > 0) patch.dismissedRecurringSuggestions = deleted;
  if (restoredCategories.length > 0) {
    patch.customCategories = [...custom, ...restoredCategories];
    const order = settings.categories ?? [];
    const add = restoredCategories.map((c) => c.id).filter((id) => !order.includes(id));
    if (add.length) patch.categories = [...order, ...add];
  }
  if (Object.keys(patch).length === 0 && deleteEntryIds.length === 0) return null;
  return { patch, deleteEntryIds, restoredRules, restoredCategories, merged };
}

/** One line for the toast: what was put right, in plain words. */
export function repairSummary(p: RepairPlan): string {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const back = [
    p.restoredRules.length ? n(p.restoredRules.length, "recurring payment", "recurring payments") : "",
    p.restoredCategories.length ? n(p.restoredCategories.length, "category", "categories") : "",
  ].filter(Boolean);
  const parts: string[] = [];
  if (back.length) parts.push(`Brought back ${back.join(" and ")}`);
  if (p.merged.length) parts.push(`${back.length ? "removed" : "Removed"} ${n(p.merged.length, "duplicate payment", "duplicate payments")}`);
  return parts.length ? `${parts.join("; ")}.` : "Tidied your settings.";
}
