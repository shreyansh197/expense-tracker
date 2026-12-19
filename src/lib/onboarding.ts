/**
 * Pure helpers for first run: whether an account is already set up, the
 * settings patch the one question adds up to, and the Finish setting up card.
 *
 * Kept out of the component so the patch is built from a fresh snapshot of
 * the account's settings (never render-time state), and so it can be tested.
 */

import type { Expense, RecurringExpense, UserSettings } from "@/types";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { getRecurringOccurrenceDays } from "@/lib/dayLedger";
import { addMoney, fromMinor, mulMoney, subMoney, sumMoney, toMinor, type Money } from "@/lib/money";
import { monthKeyOf, resolveMonthBudget, type BudgetSettings } from "@/lib/notificationDigest";

/**
 * The one question, in one place: the sign-in screen, first run (only when it
 * was never answered) and Today's "no number" panel all say it with these
 * words. It is what comes in each month, before fixed costs (`settings.salary`).
 */
export const FIRST_QUESTION = {
  question: "How much comes in each month?",
  aria: "Comes in each month",
  body: "Your in-hand pay, or what you live on in a month. A usual month is fine.",
  cta: "Show my number",
} as const;

/** What the empty field shows as an example (a placeholder, never a value), per currency. */
export const INCOME_EXAMPLE: Record<string, string> = { INR: "55,000", USD: "4,000", EUR: "3,500", GBP: "3,000" };

/** An account that already holds anything of its own has been set up before. */
export function isReturningAccount(
  s: Pick<UserSettings, "salary" | "recurringExpenses" | "customCategories" | "hiddenDefaults" | "dismissedRecurringSuggestions">,
  expenseCount: number,
): boolean {
  return (
    s.salary > 0 ||
    (s.recurringExpenses?.length ?? 0) > 0 ||
    (s.customCategories?.length ?? 0) > 0 ||
    (s.hiddenDefaults?.length ?? 0) > 0 ||
    (s.dismissedRecurringSuggestions ?? []).includes(SETUP_DUE) ||
    expenseCount > 0
  );
}

export const SETUP_DUE = "setup:due";
export const SETUP_CLOSED = "setup:closed";
export const SETUP_NO_RECURRING = "setup:no-recurring";
/** Written by the old categories step; still read nowhere, kept so old lists stay recognised. */
export const SETUP_CATEGORIES = "setup:categories";

/** A string marker in the synced `dismissedRecurringSuggestions` list, added once. */
export function withMarker(list: readonly string[] | undefined, m: string): string[] {
  const l = list ?? [];
  return l.includes(m) ? [...l] : [...l, m];
}

export function withoutMarker(list: readonly string[] | undefined, m: string): string[] {
  return (list ?? []).filter((x) => x !== m);
}

export interface SetupCardState {
  due: boolean;
  closed: boolean;
  /** A repeating payment exists, or "Nothing repeats for me" was tapped. */
  recurringDone: boolean;
  /** Still has something left to do (the You row shows it). */
  open: boolean;
  /** Open and not hidden with the cross (the Today card shows it). */
  show: boolean;
}

/**
 * One thing to finish: the fixed costs (EMI, SIP, rent). Categories are no
 * longer a step; they are made inside the form when a cost needs one, or any
 * time in You > Categories. Conservative on purpose: any repeating payment
 * (even a paused one) counts as done, so an account that finished or closed
 * setup under the old two-step rules never sees the card come back.
 */
export function setupCardState(
  s: Pick<UserSettings, "recurringExpenses" | "dismissedRecurringSuggestions"> & Partial<Pick<UserSettings, "customCategories" | "hiddenDefaults">>,
): SetupCardState {
  const markers = s.dismissedRecurringSuggestions ?? [];
  const due = markers.includes(SETUP_DUE);
  const closed = markers.includes(SETUP_CLOSED);
  const recurringDone = (s.recurringExpenses?.length ?? 0) > 0 || markers.includes(SETUP_NO_RECURRING);
  const open = due && !recurringDone;
  return { due, closed, recurringDone, open, show: open && !closed };
}

/**
 * The calm one-liner Today keeps once "Not now" has hidden the Finish setting
 * up card: shown while setup is still open and the card is hidden, gone as
 * soon as setup is complete (or the card is brought back).
 */
export function setupReminder(state: Pick<SetupCardState, "open" | "closed">): { text: string; action: string } | null {
  if (!state.open || !state.closed) return null;
  return { text: "Your number is before EMI, SIP and rent.", action: "Finish setting up" };
}

/**
 * The settings changes first run makes. A fresh account (new, and its own
 * settings already pulled) starts with no categories: every built-in is
 * hidden, and the Finish setting up card is marked due.
 */
export function planFirstRun(
  current: Pick<UserSettings, "salary" | "currency" | "hiddenDefaults" | "dismissedRecurringSuggestions"> &
    Partial<Pick<UserSettings, "monthlyBudgets" | "recurringExpenses">>,
  a: { income?: number; currency: string; fresh: boolean; pendingSalary?: number; now?: Date; spentSoFar?: number },
): Partial<UserSettings> {
  const updates: Partial<UserSettings> = {};
  if (a.income !== undefined) updates.salary = fromMinor(toMinor(a.income));
  else if (a.pendingSalary !== undefined && a.pendingSalary > 0 && !(current.salary > 0)) {
    updates.salary = fromMinor(toMinor(a.pendingSalary));
  }
  if (a.currency !== current.currency) updates.currency = a.currency;
  let markers = current.dismissedRecurringSuggestions ?? [];
  if (a.fresh) {
    const hidden = current.hiddenDefaults ?? [];
    const all = Array.from(new Set([...hidden, ...DEFAULT_CATEGORIES]));
    if (all.length !== hidden.length) updates.hiddenDefaults = all;
    if (!markers.includes(SETUP_DUE)) {
      markers = withMarker(markers, SETUP_DUE);
      updates.dismissedRecurringSuggestions = markers;
    }
  }
  // The month the person starts in: what is said to come in is shared evenly
  // over the month, so today starts from the rest of it. Stored as this
  // month's own figure, so every screen and the push digest agree.
  if (a.now && updates.salary !== undefined && updates.salary > 0) {
    const spentSoFar = spentAnswer(a.spentSoFar);
    const s = startShare({ income: updates.salary, rules: current.recurringExpenses ?? [], now: a.now, spentSoFar });
    const handSet = Number(current.monthlyBudgets?.[s.key] ?? 0) > 0;
    if (s.startDay > 1 && !handSet) {
      updates.monthlyBudgets = { ...(current.monthlyBudgets ?? {}), [s.key]: s.budget };
      // The answer (or "not sure") is kept beside the start marker, so later
      // changes to income or fixed costs work from it, not from the guess.
      updates.dismissedRecurringSuggestions = withSpentAnswer(
        withMarker(withoutStartMarker(markers), startMarker(a.now, s.budget)),
        s.key,
        spentSoFar,
      );
    }
  }
  return updates;
}

/** The example income for a currency, as the field's placeholder text and as a number. */
export function exampleIncome(code: string): { text: string; value: number } {
  const text = INCOME_EXAMPLE[code] ?? INCOME_EXAMPLE.INR;
  return { text, value: Number(text.replace(/,/g, "")) };
}

/**
 * The settings write for a brand-new account that answered "How much comes in
 * each month?" on the sign-in screen (email or Google: both leave the same
 * stash). Null when nothing was answered, so first run asks once instead.
 * Only for an account classified as new, with its own settings already here.
 */
export function setupFromSignIn(
  current: Parameters<typeof planFirstRun>[0],
  waiting: PendingBudget,
  now: Date,
): Partial<UserSettings> | null {
  if (!(typeof waiting.salary === "number" && waiting.salary > 0)) return null;
  return planFirstRun(current, {
    income: waiting.salary,
    currency: waiting.currency ?? current.currency,
    fresh: true,
    now,
    spentSoFar: waiting.spentSoFar,
  });
}

/**
 * The start month's honest estimate. `income` is what comes in each month;
 * the days before today are taken to have used an even share of everyday
 * spending (income minus fixed costs, over the days of the month). What is
 * left of the month is the budget Today works from, and Today's own
 * arithmetic (days left with today counted, fixed costs taken out) does the rest.
 *
 *   usedBefore = max(0, income − fixed) × (startDay − 1) ÷ daysInMonth
 *   budget     = income − usedBefore
 *   perDay     = floor((budget − fixed) ÷ daysLeft)      daysLeft = days left, today included
 *
 * `fixed` is every occurrence of the active rules in this month, paid or
 * not: the ones already paid are logged on their day by the app, so they
 * count as spent, and the rest as still to go. Nothing is counted twice.
 */
export function startShare(a: {
  income: number;
  rules: readonly RecurringExpense[];
  now: Date;
  /**
   * What the person says has gone out since the 1st, bills included. When
   * given it replaces the even-share guess for the days before today. The
   * bills already due before today are logged by the app on their day, so
   * they are taken off it here: nothing is counted twice.
   */
  spentSoFar?: number;
}): {
  key: string;
  startDay: number;
  daysInMonth: number;
  daysLeft: number;
  /** The guess at what the days before today already used. */
  usedBefore: number;
  /** The month's own figure: income less usedBefore. */
  budget: number;
  /** Fixed costs falling in this month. */
  committed: number;
  /** budget less fixed costs. */
  free: number;
  perDay: number;
} {
  const month = a.now.getMonth() + 1;
  const year = a.now.getFullYear();
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDay = a.now.getDate();
  const daysLeft = Math.max(1, daysInMonth - startDay + 1);
  const income = Number.isFinite(a.income) && a.income > 0 ? a.income : 0;
  const committed = committedThisMonth(a.rules, month, year);
  const everyday = Math.max(0, subMoney(income, committed));
  let usedBefore = mulMoney(everyday, (startDay - 1) / daysInMonth);
  if (a.spentSoFar !== undefined && Number.isFinite(a.spentSoFar) && a.spentSoFar >= 0) {
    const paidBefore = sumMoney(
      a.rules
        .filter((r) => r.active)
        .map((r) => mulMoney(r.amount, getRecurringOccurrenceDays(r, month, year).filter((d) => d < startDay).length)),
    );
    usedBefore = Math.min(income, Math.max(0, subMoney(a.spentSoFar, paidBefore)));
  }
  const budget = subMoney(income, usedBefore);
  const free = subMoney(budget, committed);
  const perDay = Math.floor(free / daysLeft);
  return { key: monthKeyOf(month, year), startDay, daysInMonth, daysLeft, usedBefore, budget, committed, free, perDay };
}

// The estimate is kept in step with later changes by remembering the last
// figure it wrote, in the same synced list as the setup markers.
const START_PREFIX = "start:";

export function startMarker(date: Date, budget: number): string {
  const d = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return `${START_PREFIX}${d}:${toMinor(budget)}`;
}

export function readStartMarker(list: readonly string[] | undefined): { date: Date; key: string; budget: number } | null {
  for (const m of list ?? []) {
    const hit = /^start:(\d{4})-(\d{2})-(\d{2}):(-?\d+)$/.exec(m);
    if (!hit) continue;
    const y = Number(hit[1]);
    const mo = Number(hit[2]);
    const d = Number(hit[3]);
    return { date: new Date(y, mo - 1, d), key: `${hit[1]}-${hit[2]}`, budget: fromMinor(Number(hit[4]) as Money) };
  }
  return null;
}

/**
 * The start month counts the days before sign-up once. Its own figure is
 * income less an estimate for those days (`usedBefore`); anything logged for
 * them (back-dated or imported) is part of that estimate, not on top of it.
 * So the logged amount is credited back, up to the estimate:
 *
 *   credit   = min(usedBefore, logged before the start day)
 *   unlogged = usedBefore − credit      (what the estimate still stands in for)
 *
 * Bills the app logs itself (isRecurring / recurringId) are fixed costs, never
 * part of the estimate, so they are not counted. No marker for this month (a
 * figure set by hand removes it), or no income: no credit.
 */
/** The fields of an entry the start-month credit reads (stored rows have them too). */
type CreditRow = Pick<Expense, "amount" | "day" | "month" | "year" | "deletedAt" | "isRecurring" | "recurringId">;

/**
 * The start month's figure, resolved the one way every screen uses it.
 *
 * With an answer to "since the 1st" kept for the month (`spent:` marker), the
 * figure is worked from that answer, today's income and today's fixed costs
 * (startShare), whatever figure the start marker holds: an app version from
 * before the answer existed may have rewritten the marker (and the month's
 * stored figure) from the even-share guess. Without an answer it is the
 * start marker's figure, exactly as before.
 *
 * `stored` is the marker's figure; `budget − stored` is how far a stale write
 * is off, and is added to the month's stored figure (so anything else on it,
 * such as a wish bought from savings, is kept). Pure: it never writes.
 * `rules` left out counts as no fixed costs.
 */
export function startMonthFigure(
  markers: readonly string[] | null | undefined,
  salary: number,
  month: number,
  year: number,
  rules?: readonly RecurringExpense[] | null,
): { key: string; startDay: number; stored: number; budget: number; usedBefore: number; answered: boolean } | null {
  const marker = readStartMarker(markers ?? undefined);
  const income = Number(salary) || 0;
  if (!marker || marker.key !== monthKeyOf(month, year) || !(income > 0)) return null;
  const answer = readSpentAnswer(markers ?? undefined, marker.key);
  const budget =
    answer === undefined ? marker.budget : startShare({ income, rules: rules ?? [], now: marker.date, spentSoFar: answer }).budget;
  return {
    key: marker.key,
    startDay: marker.date.getDate(),
    stored: marker.budget,
    budget,
    usedBefore: Math.max(0, subMoney(income, budget)),
    answered: answer !== undefined,
  };
}

/** How far the stored start figure is from the resolved one (0 unless an older version wrote over an answer). */
function startMonthCorrection(
  s: { salary: number; monthlyBudgets?: Readonly<Record<string, number>> | null; dismissedRecurringSuggestions?: readonly string[] | null; recurringExpenses?: readonly RecurringExpense[] | null },
  month: number,
  year: number,
): number {
  const fig = startMonthFigure(s.dismissedRecurringSuggestions, s.salary, month, year, s.recurringExpenses);
  if (!fig || !(Number(s.monthlyBudgets?.[fig.key] ?? 0) > 0)) return 0;
  return subMoney(fig.budget, fig.stored);
}

export function startMonthCredit(
  markers: readonly string[] | undefined,
  salary: number,
  expenses: readonly CreditRow[],
  month: number,
  year: number,
  /** The account's fixed costs: the answer's figure takes the bills due before the start day off it. */
  rules?: readonly RecurringExpense[] | null,
): { usedBefore: number; logged: number; credit: number; unlogged: number } {
  const none = { usedBefore: 0, logged: 0, credit: 0, unlogged: 0 };
  const fig = startMonthFigure(markers, salary, month, year, rules);
  if (!fig) return none;
  const usedBefore = fig.usedBefore;
  const startDay = fig.startDay;
  const logged = sumMoney(
    expenses
      .filter((e) => !e.deletedAt && e.month === month && e.year === year && e.day < startDay && !e.isRecurring && !e.recurringId)
      .map((e) => e.amount),
  );
  const credit = Math.min(usedBefore, logged);
  return { usedBefore, logged, credit, unlogged: subMoney(usedBefore, credit) };
}

/**
 * The month's budget for any screen that takes that month's spending off it:
 * resolveMonthBudget (own figure, or income, plus roll-over) and the start
 * month's credit. One sum, so Today, Month, "Should I?", the month card, the
 * year and the push digest agree.
 */
export function resolveMonthBudgetFor(
  s: BudgetSettings & { dismissedRecurringSuggestions?: readonly string[] | null; recurringExpenses?: readonly RecurringExpense[] | null },
  month: number,
  year: number,
  expenses: readonly CreditRow[],
): number {
  const credit = startMonthCredit(s.dismissedRecurringSuggestions ?? undefined, s.salary, expenses, month, year, s.recurringExpenses).credit;
  return addMoney(addMoney(resolveMonthBudget(s, month, year), startMonthCorrection(s, month, year)), credit);
}

/**
 * "What comes in", month by month: the figure a month is judged against
 * beside everything it spent. The same resolution as every other screen
 * (the start month's credit and its answer included), but before carry-over,
 * which that screen leaves out on purpose ("Each month starts at its own
 * figure"; the switch below it adds last month's leftover on Home).
 */
export function resolveMonthGiven(
  s: BudgetSettings & { dismissedRecurringSuggestions?: readonly string[] | null; recurringExpenses?: readonly RecurringExpense[] | null },
  month: number,
  year: number,
  expenses: readonly CreditRow[],
): number {
  return resolveMonthBudgetFor({ ...s, rolloverEnabled: false }, month, year, expenses);
}

/**
 * Roll-over leftovers for months not worked out yet: the month's own figure
 * (or income) plus the start-month credit, less what the month spent. A month
 * already in the history is never recomputed (it has been synced), a month
 * with no budget or no live entries is skipped.
 */
export function nextRolloverHistory(
  history: Readonly<Record<string, number>>,
  months: ReadonlyArray<{ key: string; month: number; year: number; rows: readonly CreditRow[] }>,
  s: Pick<BudgetSettings, "salary" | "monthlyBudgets"> & {
    dismissedRecurringSuggestions?: readonly string[] | null;
    recurringExpenses?: readonly RecurringExpense[] | null;
  },
): { history: Record<string, number>; changed: boolean } {
  const next = { ...history };
  let changed = false;
  for (const { key, month, year, rows } of months) {
    if (next[key] !== undefined) continue;
    const override = s.monthlyBudgets?.[key];
    const own = override !== undefined && override !== null && override > 0 ? override : 0;
    const budget = own > 0 ? addMoney(own, startMonthCorrection(s, month, year)) : s.salary;
    if (!budget) continue;
    const active = rows.filter((r) => !r.deletedAt);
    if (active.length === 0) continue;
    const total = active.reduce((sum, r) => addMoney(sum, r.amount), 0);
    const credit = startMonthCredit(s.dismissedRecurringSuggestions ?? undefined, s.salary, active, month, year, s.recurringExpenses).credit;
    next[key] = subMoney(addMoney(budget, credit), total);
    changed = true;
  }
  return { history: next, changed };
}

export function withoutStartMarker(list: readonly string[] | undefined): string[] {
  return (list ?? []).filter((x) => !x.startsWith(START_PREFIX));
}

// The answer to "Since the 1st, about how much has gone out?", kept as its own
// marker next to the start marker: `spent:YYYY-MM:<minor units>`. The start
// marker's format is unchanged, so an older app version on another device
// still reads it; such a version ignores this one.
const SPENT_PREFIX = "spent:";

/** A usable answer, or undefined for blank / "not sure" / nonsense. */
export function spentAnswer(v: number | null | undefined): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? fromMinor(toMinor(v)) : undefined;
}

export function spentMarker(key: string, amount: number): string {
  return `${SPENT_PREFIX}${key}:${toMinor(amount)}`;
}

/** The answer kept for a month (key "YYYY-MM"), or undefined when none was given. */
export function readSpentAnswer(list: readonly string[] | undefined, key: string): number | undefined {
  for (const m of list ?? []) {
    const hit = /^spent:(\d{4}-\d{2}):(\d+)$/.exec(m);
    if (hit && hit[1] === key) return fromMinor(Number(hit[2]) as Money);
  }
  return undefined;
}

/** The list with this month's answer replaced (or removed, when there is none). Other months' are kept. */
export function withSpentAnswer(list: readonly string[] | undefined, key: string, amount: number | undefined): string[] {
  const head = `${SPENT_PREFIX}${key}:`;
  const out = (list ?? []).filter((x) => !x.startsWith(head));
  return amount === undefined ? out : [...out, spentMarker(key, amount)];
}

/**
 * The start month's estimate as every screen works it: the start marker's
 * day, and the answer kept for that month when there is one. Null outside a
 * start month with income.
 */
export function startShareNow(
  s: Pick<UserSettings, "salary" | "dismissedRecurringSuggestions">,
  rules: readonly RecurringExpense[],
): (ReturnType<typeof startShare> & { answered: boolean }) | null {
  const marker = readStartMarker(s.dismissedRecurringSuggestions);
  if (!marker || !(s.salary > 0)) return null;
  const spentSoFar = readSpentAnswer(s.dismissedRecurringSuggestions, marker.key);
  return { ...startShare({ income: s.salary, rules, now: marker.date, spentSoFar }), answered: spentSoFar !== undefined };
}

/**
 * "Is this everything you spent since the 1st?" after an import: the answer a
 * Yes keeps. It is everything logged in the start month before the start day,
 * bills included (the same meaning as the typed answer: startShare takes the
 * bills due before that day back off it). Null when it cannot be totalled in
 * one currency, or nothing is logged for those days.
 */
export function loggedSinceFirst(
  markers: readonly string[] | undefined,
  rows: readonly (CreditRow & { currency?: string | null })[],
  baseCurrency: string,
): number | null {
  const marker = readStartMarker(markers);
  if (!marker) return null;
  const month = marker.date.getMonth() + 1;
  const year = marker.date.getFullYear();
  const before = rows.filter((e) => !e.deletedAt && e.month === month && e.year === year && e.day < marker.date.getDate());
  if (before.length === 0) return null;
  if (before.some((e) => e.currency && e.currency !== baseCurrency)) return null;
  return sumMoney(before.map((e) => e.amount));
}

/**
 * When what comes in, or the fixed costs, change during the start month, the
 * estimate moves with them. Applied as a difference to this month's figure,
 * so anything else added to it (a wish bought from savings) is kept. Returns
 * {} when there is nothing to keep in step: another month, no estimate, or
 * a figure set by hand (which removes the marker).
 */
export function planStartMonth(
  current: Pick<UserSettings, "salary" | "recurringExpenses" | "monthlyBudgets" | "dismissedRecurringSuggestions">,
  /** `spentSoFar`: a new answer to "since the 1st" (Today's sheet, or Yes after an import). */
  patch: Partial<Pick<UserSettings, "salary" | "recurringExpenses">> & { spentSoFar?: number },
  now: Date,
): Partial<UserSettings> {
  const marker = readStartMarker(current.dismissedRecurringSuggestions);
  if (!marker) return {};
  if (marker.key !== monthKeyOf(now.getMonth() + 1, now.getFullYear())) return {};
  const own = current.monthlyBudgets?.[marker.key];
  if (own === undefined || !(Number(own) > 0)) return {};
  const salary = patch.salary ?? current.salary;
  if (!(salary > 0)) return {};
  const rules = patch.recurringExpenses ?? current.recurringExpenses ?? [];
  // The answer kept for the start month stands until a new one is given.
  const kept = readSpentAnswer(current.dismissedRecurringSuggestions, marker.key);
  const given = spentAnswer(patch.spentSoFar);
  const spentSoFar = given ?? kept;
  const next = startShare({ income: salary, rules, now: marker.date, spentSoFar }).budget;
  const newAnswer = given !== undefined && given !== kept;
  if (next === marker.budget && !newAnswer) return {};
  let markers = current.dismissedRecurringSuggestions ?? [];
  if (next !== marker.budget) markers = withMarker(withoutStartMarker(markers), startMarker(marker.date, next));
  if (newAnswer) markers = withSpentAnswer(markers, marker.key, given);
  return {
    ...(next !== marker.budget
      ? { monthlyBudgets: { ...(current.monthlyBudgets ?? {}), [marker.key]: addMoney(Number(own), subMoney(next, marker.budget)) } }
      : {}),
    dismissedRecurringSuggestions: markers,
  };
}

/** Set once any account has signed in on this device; the sign-in screen then opens on "Welcome back". */
export const SIGNED_IN_BEFORE_KEY = "expenstream-signed-in-before";

// The sign-in budget, held per device until the account's settings are known.
export const PENDING_BUDGET_KEY = "expenstream-pending-budget";
const pendingKey = (uid: string | null | undefined) => `${PENDING_BUDGET_KEY}-${uid ?? ""}`;

/** The sign-in answer waiting for the account: income, its currency, and (mid-month) what has gone out since the 1st. */
export type PendingBudget = { salary?: number; currency?: string; spentSoFar?: number };

export function readPendingBudget(uid: string | null | undefined): PendingBudget | null {
  try {
    const raw = localStorage.getItem(pendingKey(uid));
    return raw ? (JSON.parse(raw) as PendingBudget) : null;
  } catch {
    return null;
  }
}

export function stashPendingBudget(uid: string | null | undefined, p: PendingBudget): void {
  try {
    localStorage.setItem(pendingKey(uid), JSON.stringify(p));
  } catch {
    /* private mode: the answer is simply asked again */
  }
}

export function clearPendingBudget(uid: string | null | undefined): void {
  try {
    localStorage.removeItem(pendingKey(uid));
  } catch {
    /* nothing to clear */
  }
}

/** What the active rules will log this month, whether or not they have yet. */
export function committedThisMonth(rules: readonly RecurringExpense[], month: number, year: number): number {
  return sumMoney(
    rules.filter((r) => r.active).map((r) => mulMoney(r.amount, getRecurringOccurrenceDays(r, month, year).length)),
  );
}

/**
 * Whether Today shows its first-days layout: the ring with the number in it,
 * the Finish setting up card and the quick log, in place of the month's
 * calendar. It is for an account that first run set up (its "due" marker is
 * there) until the first spend of the month is written down by hand; the
 * repeating payments that log themselves do not count.
 */
export function showsFirstDays(a: { due: boolean; isCurrentMonth: boolean; hasBudget: boolean; manualEntries: number }): boolean {
  return a.due && a.isCurrentMonth && a.hasBudget && a.manualEntries === 0;
}

/**
 * What sits under the ring once repeating payments are taken out: their
 * names when two or fewer fit on a line ("after EMI and SIP"), else a count.
 */
export function afterCaption(rules: readonly Pick<RecurringExpense, "remark" | "active">[], noRecurring = false): string {
  const names = rules
    .filter((r) => r.active)
    .map((r) => (r.remark ?? "").trim())
    .filter(Boolean);
  const unique = Array.from(new Set(names));
  const active = rules.filter((r) => r.active).length;
  if (active === 0) return noRecurring ? "nothing fixed to take out" : "before EMI, SIP and rent";
  if (unique.length === 0) return "after your fixed costs";
  const joined = unique.length === 1 ? unique[0] : `${unique[0]} and ${unique[1]}`;
  if (unique.length <= 2 && active <= 2 && joined.length <= 28) return `after ${joined}`;
  return "after your fixed costs";
}

/**
 * Three made-up lines for the receipt before anything is logged, scaled to
 * the person's own number so they are plausible in any currency (a lunch is
 * about 9% of a day's number, an auto 3%, a chai 1%), rounded to 5. Null
 * when a day's number is too small for that to mean anything.
 */
export function exampleReceipt(perDay: number): { lines: { what: string; category: string; amount: number }[]; left: number } | null {
  if (!Number.isFinite(perDay) || perDay < 200) return null;
  const nice = (share: number) => Math.max(5, Math.round((perDay * share) / 5) * 5);
  const lines = [
    { what: "Lunch", category: "Food", amount: nice(0.0873) },
    { what: "Auto", category: "Travel", amount: nice(0.0327) },
    { what: "Chai", category: "Food", amount: nice(0.0109) },
  ];
  return { lines, left: subMoney(perDay, sumMoney(lines.map((l) => l.amount))) };
}

/**
 * The drop when fixed costs are added: the number before they come out, the
 * number after, and what is still to go. `committed` is what Today already
 * counts (payments still due, never ones already logged), so the
 * three figures always add up on screen: remaining − committed = free,
 * and free ÷ days left = after.
 */
export function numberDrop(a: { remaining: number; committed: number; daysLeft: number }): { before: number; after: number; free: number } {
  const free = subMoney(a.remaining, a.committed);
  const per = (n: number) => (a.daysLeft > 0 ? Math.floor(n / a.daysLeft) : n);
  return { before: per(a.remaining), after: per(free), free };
}

// The one-time "number drops" screen: shown once per account on this device.
export const DROPPED_KEY = "expenstream-number-dropped";
const droppedKey = (uid: string | null | undefined) => `${DROPPED_KEY}-${uid ?? ""}`;

export function readNumberDropped(uid: string | null | undefined): boolean {
  try {
    return localStorage.getItem(droppedKey(uid)) === "1";
  } catch {
    return true; // no storage to remember it in: never play it
  }
}

export function markNumberDropped(uid: string | null | undefined): void {
  try {
    localStorage.setItem(droppedKey(uid), "1");
  } catch {
    /* nothing to remember it in */
  }
}

/** 1 → "1st", 20 → "20th": a day of the month as people say it. */
export function ordinalDay(n: number): string {
  const v = n % 100;
  const suffix = v >= 11 && v <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}
