/**
 * Month tips — what to say about the month, computed rather than canned.
 *
 * Every tip here is derived from the user's own figures and only appears
 * when its condition holds. That matters more than it sounds: advice that
 * does not fit the data is worse than no advice, because it teaches people
 * to ignore the panel. There is no "spend less on coffee" unless coffee is
 * actually the problem.
 *
 * Each generator returns at most one tip, with a weight. The caller sorts
 * and takes the top few, so a month with nothing alarming shows the calm
 * observations and a month in trouble leads with the trouble.
 */
import type { CategoryId, Expense } from "@/types";
import { roundCurrency } from "@/lib/calculations";
import { addMoney, subMoney, sumMoney } from "@/lib/money";
import { median } from "@/lib/monthModel";
import type { MonthForecast, MonthSpine, MonthDelta, CategoryRow } from "@/lib/monthModel";

export type TipKind =
  | "over"
  | "oneoff"
  | "committed"
  | "pace"
  | "category"
  | "weekday"
  | "compare"
  | "streak"
  | "ontrack";

/** A small visual carried by the card, kept to two shapes on purpose. */
export type TipMark =
  | { type: "bars"; values: number[]; highlight: number; labels: string[] }
  | { type: "split"; share: number };

export interface Tip {
  id: string;
  kind: TipKind;
  /** One plain sentence. No jargon, no percentages in the headline. */
  headline: string;
  /** The supporting detail, one sentence. */
  detail?: string;
  weight: number;
  /** True when this is good news, so the card can read differently. */
  good?: boolean;
  mark?: TipMark;
}

export interface TipInput {
  expenses: readonly Expense[];
  categories: readonly CategoryRow[];
  forecast: MonthForecast;
  spine: MonthSpine;
  delta: MonthDelta;
  /** Shrunk day-of-week factors, index 0 = Sunday. */
  weekdayFactors: readonly number[];
  streak: number;
  budget: number;
  dailyShare: number;
  month: number;
  year: number;
  daysInMonth: number;
  /** Today's date number; 0 for a month not started. */
  today: number;
  money: (n: number) => string;
  categoryName: (id: CategoryId) => string;
}

const WEEKDAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];

function live(expenses: readonly Expense[]): Expense[] {
  return expenses.filter((e) => !e.deletedAt);
}

function oneOffs(expenses: readonly Expense[]): Expense[] {
  return live(expenses).filter((e) => !e.isRecurring && !e.recurringId);
}

/** How many dates with weekday `w` are still to come this month. */
function weekdaysLeft(w: number, month: number, year: number, daysInMonth: number, today: number): number {
  let n = 0;
  for (let d = today + 1; d <= daysInMonth; d++) {
    if (new Date(year, month - 1, d).getDay() === w) n += 1;
  }
  return n;
}

// ── Generators ───────────────────────────────────────────────────

/** Already past the budget. Nothing else matters as much. */
function tipOver(i: TipInput): Tip | null {
  if (i.spine.overBy <= 0) return null;
  return {
    id: "over",
    kind: "over",
    headline: `You're ${i.money(Math.round(i.spine.overBy))} past your budget.`,
    detail:
      i.forecast.remainingDays > 0
        ? `That's counting the recurring payments still due, with ${i.forecast.remainingDays} days left to go.`
        : "The month is closed.",
    weight: 95,
  };
}

/**
 * The most useful thing you can tell someone having a bad month: whether
 * it is a habit or two unusual payments. Only fires when taking the big
 * ones out genuinely brings the rest under the daily share.
 */
function tipOneOff(i: TipInput): Tip | null {
  const list = oneOffs(i.expenses).sort((a, b) => subMoney(b.amount, a.amount));
  if (list.length < 4 || i.forecast.completedDays < 3) return null;

  const top = list.slice(0, 2);
  const topTotal = sumMoney(top.map((e) => e.amount));
  const monthTotal = sumMoney(live(i.expenses).map((e) => e.amount));
  if (monthTotal <= 0 || topTotal / monthTotal < 0.25) return null;

  const rest = subMoney(
    sumMoney(list.map((e) => e.amount)),
    topTotal,
  );
  const restRate = rest / Math.max(1, i.forecast.completedDays);
  if (i.dailyShare <= 0 || restRate >= i.dailyShare) return null;

  const names = top.map((e) => e.remark || i.categoryName(e.category));
  return {
    id: "oneoff",
    kind: "oneoff",
    headline: `Two payments are ${i.money(Math.round(topTotal))} of your month.`,
    detail: `${names[0]} and ${names[1]}. Without them you're at ${i.money(Math.round(restRate))} a day — under your ${i.money(Math.round(i.dailyShare))} share.`,
    weight: 90,
    mark: { type: "split", share: topTotal / monthTotal },
  };
}

/** Headroom that is not really headroom, because it is already promised. */
function tipCommitted(i: TipInput): Tip | null {
  const left = subMoney(i.budget, i.forecast.spent);
  if (i.forecast.committedToCome <= 0 || left <= 0) return null;
  if (i.forecast.committedToCome / left < 0.25) return null;
  return {
    id: "committed",
    kind: "committed",
    headline: `${i.money(Math.round(i.forecast.committedToCome))} of what's left is already promised.`,
    detail: `Recurring payments still to come. Your real room is ${i.money(Math.round(i.spine.headroom))}.`,
    weight: 85,
    mark: { type: "split", share: Math.min(1, i.forecast.committedToCome / left) },
  };
}

/** What finishing at the current rate would actually cost. */
function tipPace(i: TipInput): Tip | null {
  if (i.forecast.remainingDays <= 0 || i.spine.overBy > 0) return null;
  if (i.forecast.dailyRate <= i.spine.freePerDay) return null;
  const over = subMoney(i.forecast.projected, i.budget);
  if (over <= 0) return null;
  return {
    id: "pace",
    kind: "pace",
    headline: `Hold to ${i.money(Math.round(i.spine.freePerDay))} a day and you land on budget.`,
    detail: `Carry on at ${i.money(Math.round(i.forecast.dailyRate))} and you finish about ${i.money(Math.round(over))} over.`,
    weight: 80,
  };
}

/** One concrete thing to skip, sized from what that category actually costs. */
function tipCategory(i: TipInput): Tip | null {
  if (i.forecast.remainingDays < 7) return null;
  const weeks = Math.floor(i.forecast.remainingDays / 7);
  if (weeks < 1) return null;

  // The biggest category you can actually choose to spend less on.
  const row = i.categories.find((c) => c.total > c.committed && c.total > 0);
  if (!row) return null;

  const items = oneOffs(i.expenses).filter((e) => e.category === row.category);
  if (items.length < 3) return null;

  const typical = median([...items.map((e) => e.amount)].sort((a, b) => a - b));
  if (typical <= 0) return null;
  const saved = roundCurrency(typical * weeks);
  // Worth acting on, not worth a whole day's budget: requiring a full
  // daily share here suppressed a saving of 2.7% of the month, which is a
  // perfectly good thing to point out.
  if (saved < i.dailyShare / 2) return null;

  return {
    id: "category",
    kind: "category",
    headline: `Skipping one ${i.categoryName(row.category)} a week saves ${i.money(Math.round(saved))}.`,
    detail: `They run about ${i.money(Math.round(typical))} each, and there are ${weeks} weeks left.`,
    weight: 70,
  };
}

/**
 * A habit, rather than a number: which day of the week costs most. This is
 * the one tip that tells people something about themselves they probably
 * have not noticed.
 */
function tipWeekday(i: TipInput): Tip | null {
  if (i.forecast.remainingDays < 5) return null;
  const factors = [...i.weekdayFactors];
  if (factors.length !== 7) return null;
  let best = 0;
  for (let w = 1; w < 7; w++) if (factors[w] > factors[best]) best = w;
  if (factors[best] < 1.35) return null;

  const left = weekdaysLeft(best, i.month, i.year, i.daysInMonth, i.today);
  if (left < 2) return null;

  const perDay = i.forecast.dailyRate * factors[best];
  return {
    id: "weekday",
    kind: "weekday",
    headline: `${WEEKDAY_NAMES[best]} cost you about ${factors[best].toFixed(1)}× a normal day.`,
    detail: `${left} left this month — roughly ${i.money(Math.round(perDay * left))} at that rate.`,
    weight: 62,
    mark: { type: "bars", values: factors, highlight: best, labels: WEEKDAY_SHORT },
  };
}

/** Same number of days into each month, so the comparison is fair. */
function tipCompare(i: TipInput): Tip | null {
  if (!i.delta.samePeriod || i.delta.previous <= 0 || i.delta.changePct === null) return null;
  if (Math.abs(i.delta.changePct) < 15) return null;
  const up = i.delta.change > 0;
  return {
    id: "compare",
    kind: "compare",
    headline: up
      ? `You're ${i.money(Math.round(i.delta.change))} ahead of last month.`
      : `You're ${i.money(Math.round(Math.abs(i.delta.change)))} behind last month — in a good way.`,
    detail: `Same stretch of days, ${i.money(Math.round(i.delta.previous))} then.`,
    weight: up ? 58 : 50,
    good: !up,
  };
}

/** Worth saying out loud when it is going well. */
function tipOnTrack(i: TipInput): Tip | null {
  if (i.budget <= 0 || i.forecast.remainingDays <= 0) return null;
  if (i.forecast.projected >= i.budget) return null;
  return {
    id: "ontrack",
    kind: "ontrack",
    headline: `On pace to finish ${i.money(Math.round(subMoney(i.budget, i.forecast.projected)))} under.`,
    detail: `At ${i.money(Math.round(i.forecast.dailyRate))} a day, with ${i.forecast.remainingDays} days to go.`,
    weight: 75,
    good: true,
  };
}

function tipStreak(i: TipInput): Tip | null {
  if (i.streak < 3) return null;
  return {
    id: "streak",
    kind: "streak",
    headline: `${i.streak} days running under your daily share.`,
    detail: `${i.money(Math.round(i.dailyShare))} a day is the line.`,
    weight: 45,
    good: true,
  };
}

const GENERATORS = [
  tipOver,
  tipOneOff,
  tipCommitted,
  tipPace,
  tipOnTrack,
  tipCategory,
  tipWeekday,
  tipCompare,
  tipStreak,
];

/**
 * The tips worth showing, most pressing first. `limit` keeps the card row
 * short — a stack of nine is a report, not a nudge.
 */
export function buildTips(input: TipInput, limit = 4): Tip[] {
  const out: Tip[] = [];
  for (const gen of GENERATORS) {
    const tip = gen(input);
    if (tip) out.push(tip);
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, limit);
}

/** Total of a set of amounts — exported for the tests' convenience. */
export function totalOf(expenses: readonly Expense[]): number {
  return expenses.reduce((s, e) => addMoney(s, e.amount), 0);
}
