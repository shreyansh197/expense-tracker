/**
 * Day ledger — the per-day view behind the redesigned Home.
 *
 * Home shows the month as one dot per day (size = what was spent, colour =
 * over/under the even daily share), dashed rings for recurring payments still
 * to come, a one-tap "repeat yesterday" chip and a category guess for the
 * Add button. Everything here is pure so it can be unit-tested and reused by
 * the hooks; all money arithmetic goes through `@/lib/money`.
 */
import type { CategoryId, Expense, RecurringExpense, RecurringFrequency } from "@/types";
import { roundCurrency } from "@/lib/calculations";
import { subMoney, sumMoney } from "@/lib/money";

const MS_PER_DAY = 86_400_000;

function daysIn(month: number, year: number): number {
  return new Date(year, month, 0).getDate();
}

function isLive(e: Expense): boolean {
  return !e.deletedAt;
}

// ── Even daily share & allowance ────────────────────────────────

/** The budget spread evenly across the month (₹59,486 / 31 → ₹1,918.9). */
export function getEvenDailyShare(budget: number, daysInMonth: number): number {
  if (budget <= 0 || daysInMonth <= 0) return 0;
  return roundCurrency(budget / daysInMonth);
}

/**
 * What the user could spend per remaining day after logging `amount` now.
 * Unlike `getPaceToStayUnder` this may go negative, so the form can say
 * "this takes you past your month" instead of silently showing 0.
 */
export function getAllowanceAfter(remaining: number, daysRemaining: number, amount = 0): number {
  if (daysRemaining <= 0) return 0;
  return roundCurrency(subMoney(remaining, amount) / daysRemaining);
}

// ── Per-day summaries (the dots) ─────────────────────────────────

export interface DaySummary {
  day: number;
  /** Money spent on this day (0 when nothing was logged). */
  total: number;
  /** Number of live expenses on this day. */
  count: number;
  /** How many of them were logged automatically by a recurring rule. */
  autoLogged: number;
  /** True when `total` is above the even daily share (red dot). */
  over: boolean;
}

/** One summary per day of the month, in order (index 0 = day 1). */
export function getDaySummaries(
  expenses: Expense[],
  month: number,
  year: number,
  dailyShare: number,
): DaySummary[] {
  const n = daysIn(month, year);
  const buckets: Expense[][] = Array.from({ length: n }, () => []);
  for (const e of expenses) {
    if (!isLive(e) || e.month !== month || e.year !== year) continue;
    if (e.day < 1 || e.day > n) continue;
    buckets[e.day - 1].push(e);
  }
  return buckets.map((list, i) => {
    const total = sumMoney(list.map((e) => e.amount));
    return {
      day: i + 1,
      total,
      count: list.length,
      autoLogged: list.filter((e) => e.isRecurring).length,
      over: dailyShare > 0 && total > dailyShare,
    };
  });
}

/**
 * Dot diameter for a day's total, in px. Square-root scaling keeps a ₹14,000
 * day from dwarfing everything while a ₹100 day is still visible.
 */
export function getDotSize(total: number, min = 10, max = 36, factor = 0.22): number {
  if (total <= 0) return 0;
  return Math.min(max, min + Math.sqrt(total) * factor);
}

// ── Recurring occurrences (the dashed rings) ─────────────────────

const STEP_DAYS: Partial<Record<RecurringFrequency, number>> = { weekly: 7, "bi-weekly": 14 };
const STEP_MONTHS: Partial<Record<RecurringFrequency, number>> = { quarterly: 3, annual: 12 };

/**
 * Days of `month`/`year` on which a recurring expense falls, honouring its
 * frequency. Until now only `day` was used, so weekly, bi-weekly, quarterly
 * and annual rules all behaved as monthly.
 *
 * - monthly: `day` every month (clamped to the month's length, so 31 → 30/28).
 * - weekly / bi-weekly: every 7 / 14 days from the anchor date.
 * - quarterly / annual: `day` every 3 / 12 months from the anchor month.
 *
 * The anchor is `day` in the month the rule was created (`createdAt`). Rules
 * without a usable `createdAt` are anchored to the requested month.
 */
export function getRecurringOccurrenceDays(r: RecurringExpense, month: number, year: number): number[] {
  const n = daysIn(month, year);
  const frequency: RecurringFrequency = r.frequency ?? "monthly";
  if (frequency === "monthly") return [Math.min(Math.max(1, r.day), n)];

  const created = r.createdAt > 0 ? new Date(r.createdAt) : new Date(year, month - 1, 1);
  const aYear = created.getFullYear();
  const aMonth = created.getMonth() + 1;
  const anchorDay = Math.min(Math.max(1, r.day), daysIn(aMonth, aYear));

  const stepMonths = STEP_MONTHS[frequency];
  if (stepMonths) {
    const diff = (year * 12 + month) - (aYear * 12 + aMonth);
    if (diff < 0 || diff % stepMonths !== 0) return [];
    return [Math.min(Math.max(1, r.day), n)];
  }

  const step = STEP_DAYS[frequency];
  if (!step) return [];
  // UTC day numbers avoid DST shifts in the 7/14-day arithmetic.
  const anchor = Date.UTC(aYear, aMonth - 1, anchorDay) / MS_PER_DAY;
  const first = Date.UTC(year, month - 1, 1) / MS_PER_DAY;
  const last = Date.UTC(year, month - 1, n) / MS_PER_DAY;
  if (last < anchor) return [];
  let k = Math.max(0, Math.ceil((first - anchor) / step));
  const days: number[] = [];
  for (let d = anchor + k * step; d <= last; d = anchor + ++k * step) {
    days.push(new Date(d * MS_PER_DAY).getUTCDate());
  }
  return days;
}

export interface PlannedItem {
  recurring: RecurringExpense;
  day: number;
}

/**
 * Active recurring expenses still to come this month, from `fromDay`
 * (inclusive) on, grouped by day. An occurrence already logged (an expense
 * with the same `recurringId` on that day) is left out.
 */
export function getPlannedByDay(
  recurring: RecurringExpense[],
  expenses: Expense[],
  month: number,
  year: number,
  fromDay = 1,
): Map<number, PlannedItem[]> {
  const logged = new Set(
    expenses
      .filter((e) => isLive(e) && e.recurringId && e.month === month && e.year === year)
      .map((e) => `${e.recurringId}:${e.day}`),
  );
  // A bill paid by hand and also set up as repeating: an entry typed in
  // with the rule's category and exact amount, within five days of the due
  // day, pays that occurrence. Each such entry pays one occurrence only.
  const byHand = expenses.filter(
    (e) => isLive(e) && !e.recurringId && e.month === month && e.year === year,
  );
  const claimed = new Set<string>();
  const paidByHand = (r: RecurringExpense, day: number): boolean => {
    const hit = byHand.find(
      (e) => !claimed.has(e.id) && e.category === r.category && e.amount === r.amount && Math.abs(e.day - day) <= 5,
    );
    if (!hit) return false;
    claimed.add(hit.id);
    return true;
  };
  const byDay = new Map<number, PlannedItem[]>();
  for (const r of recurring) {
    if (!r.active) continue;
    for (const day of getRecurringOccurrenceDays(r, month, year)) {
      if (logged.has(`${r.id}:${day}`)) continue;
      // Claimed even for days before fromDay, so one entry cannot pay twice.
      if (paidByHand(r, day)) continue;
      if (day < fromDay) continue;
      const list = byDay.get(day) ?? [];
      list.push({ recurring: r, day });
      byDay.set(day, list);
    }
  }
  return byDay;
}

/** Total of a day's planned items (dashed ring size / "₹X due"). */
export function getPlannedTotal(items: PlannedItem[] | undefined): number {
  return sumMoney((items ?? []).map((p) => p.recurring.amount));
}

// ── Smart defaults for logging ───────────────────────────────────

function dateKey(e: Pick<Expense, "year" | "month" | "day">): number {
  return Date.UTC(e.year, e.month - 1, e.day) / MS_PER_DAY;
}

function recent(expenses: Expense[], now: Date, windowDays: number): Expense[] {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY;
  return expenses.filter((e) => isLive(e) && today - dateKey(e) >= 0 && today - dateKey(e) < windowDays);
}

/**
 * Categories ordered by how often they were used in the last `windowDays`
 * (the quick-log row). Unused categories keep their original order at the end.
 */
export function rankCategories(
  expenses: Expense[],
  categories: CategoryId[],
  now: Date = new Date(),
  windowDays = 60,
): CategoryId[] {
  const counts = new Map<CategoryId, number>();
  for (const e of recent(expenses, now, windowDays)) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  return categories
    .map((id, i) => ({ id, i, c: counts.get(id) ?? 0 }))
    .sort((a, b) => b.c - a.c || a.i - b.i)
    .map((x) => x.id);
}

/**
 * The category the Add button should open on.
 *
 * The time of day only gets to decide when it has actually decided: a
 * category has to be more than half of what was logged within ±`hourWindow`
 * of this hour. Short of that, the guess is the category logged most
 * recently — the chip you last tapped.
 *
 * It used to take whichever category appeared most, which is a plurality and
 * not a decision. A catch-all for small, frequent payments is by construction
 * the category with the most rows, so it won every hour of every day however
 * little money went through it, and the guess never moved.
 *
 * Counting rows is still right — the guess is about what you are about to
 * type, not about where the money goes.
 */
export function guessCategory(
  expenses: Expense[],
  now: Date = new Date(),
  fallback: CategoryId | null = null,
  hourWindow = 2,
  windowDays = 60,
): CategoryId | null {
  const pool = recent(expenses, now, windowDays);
  if (pool.length === 0) return fallback;
  const hour = now.getHours();
  const near = pool.filter((e) => {
    if (!e.createdAt) return false;
    const h = new Date(e.createdAt).getHours();
    const diff = Math.abs(h - hour);
    return Math.min(diff, 24 - diff) <= hourWindow;
  });
  return majority(near) ?? lastLogged(pool) ?? fallback;
}

/** The category more than half of `list` was logged to, or nothing. */
function majority(list: Expense[]): CategoryId | null {
  if (list.length === 0) return null;
  const counts = new Map<CategoryId, number>();
  let best: CategoryId | null = null;
  let bestCount = 0;
  for (const e of list) {
    const c = (counts.get(e.category) ?? 0) + 1;
    counts.set(e.category, c);
    if (c > bestCount) { best = e.category; bestCount = c; }
  }
  return bestCount * 2 > list.length ? best : null;
}

/**
 * The category of the most recently written entry — by `createdAt`, and by
 * the date it was filed under when it has none, so a CSV import or a row
 * synced from a client that did not set `createdAt` still answers.
 */
function lastLogged(pool: Expense[]): CategoryId | null {
  let best: Expense | null = null;
  for (const e of pool) {
    if (!best) { best = e; continue; }
    const a = e.createdAt ?? 0;
    const b = best.createdAt ?? 0;
    if (a !== b) { if (a > b) best = e; continue; }
    if (dateKey(e) > dateKey(best)) best = e;
  }
  return best?.category ?? null;
}

/**
 * The expense the "repeat" chip offers: the last one logged the day before
 * `now` (by `createdAt`, then list order). Recurring auto-logs are skipped —
 * repeating a SIP by hand would double it.
 */
export function getRepeatCandidate(expenses: Expense[], now: Date = new Date()): Expense | null {
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const list = expenses.filter(
    (e) => isLive(e) && !e.isRecurring && e.day === y.getDate() && e.month === y.getMonth() + 1 && e.year === y.getFullYear(),
  );
  if (list.length === 0) return null;
  return list.reduce((a, b) => ((b.createdAt ?? 0) >= (a.createdAt ?? 0) ? b : a));
}
