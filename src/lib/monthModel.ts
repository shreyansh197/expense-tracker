/**
 * Month model — the maths behind the Month screen.
 *
 * This replaces the forecasting in `lib/calculations.ts`, which had four
 * problems worth naming, because the fixes below only make sense against
 * them:
 *
 *  1. `getDayOfWeekFactors` divided each weekday's spend by the NUMBER OF
 *     EXPENSES on that weekday, so it measured average transaction size,
 *     not average spend per day — and days with no spend were dropped
 *     entirely, biasing every factor upward.
 *  2. `getWeightedForecast` projected the remaining days from historical
 *     averages alone, so a month running at twice the usual rate forecast
 *     as if it were ordinary.
 *  3. Recurring payments were smeared across the remaining days as part of
 *     an average daily rate — mistimed, and double-counted, because that
 *     same average was computed from history that already contained them.
 *  4. One-off purchases propagated forward: buy a laptop on the 3rd and the
 *     forecast assumed you would keep buying laptops.
 *
 * The model here splits the month into two populations. Spending driven by
 * a recurring rule is COMMITTED — the app knows the amount and the date, so
 * it is not forecast at all. Everything else is DISCRETIONARY, and only
 * that part is modelled, from a winsorised daily rate that blends this
 * month with your history as the month fills in.
 *
 * Every function is pure and takes `now` explicitly, so the tests can place
 * themselves anywhere in a month. Money arithmetic goes through `@/lib/money`.
 */
import type { CategoryId, Expense, RecurringExpense } from "@/types";
import { roundCurrency } from "@/lib/calculations";
import { addMoney, mulMoney, subMoney, sumMoney } from "@/lib/money";
import { getPlannedByDay, getPlannedTotal } from "@/lib/dayLedger";

// ── Tunables ─────────────────────────────────────────────────────

/** Daily totals above this quantile are capped before averaging, so a
 *  one-off purchase counts in the total but does not project forward. */
export const WINSOR_Q = 0.95;

/** Shrinkage constant for day-of-week factors. A weekday seen `k` times is
 *  pulled halfway back to "no effect"; seen far more, it is trusted. */
export const DOW_SHRINK_K = 4;

/** Blend constant. At `k` completed days this month and history carry equal
 *  weight; before that history dominates, after it this month does. */
export const BLEND_K = 7;

/** Weight on the newest month in the historical rate. */
export const HISTORY_ALPHA = 0.35;

/** z for an 80% interval. Wide enough to be honest, narrow enough to use. */
export const Z80 = 1.2816;

// ── Small statistics helpers ─────────────────────────────────────

function daysIn(month: number, year: number): number {
  return new Date(year, month, 0).getDate();
}

function isLive(e: Expense): boolean {
  return !e.deletedAt;
}

/** True when the expense came from a recurring rule. */
export function isCommitted(e: Expense): boolean {
  return !!e.isRecurring || !!e.recurringId;
}

/** The earliest date present in the data, or null when there is none. */
function earliestDate(expenses: readonly Expense[]): Date | null {
  let best: Date | null = null;
  for (const e of expenses) {
    if (!isLive(e)) continue;
    const d = new Date(e.year, e.month - 1, e.day);
    if (!best || d < best) best = d;
  }
  return best;
}

/** Linear-interpolated quantile of an ascending array. */
export function quantile(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const idx = (n - 1) * Math.min(Math.max(p, 0), 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** Below this many completed days there is nothing to call an outlier against. */
export const WINSOR_MIN_N = 5;

/**
 * Pull the top of the series down to the highest value that is kept.
 *
 * This is the correction that matters most in practice. A ₹50,000 laptop
 * belongs in the month's total, but treating it as evidence of a
 * ₹50,000-a-day habit makes the forecast useless for the rest of the month.
 *
 * Note this caps by COUNT, not at an interpolated quantile. Taking the 95th
 * percentile of seven values lands at `sorted[5.7]`, which interpolates most
 * of the way into the outlier itself — so with one ₹50,000 day among six
 * ₹500 days the "cap" came out at ₹35,500 and the rate still rose elevenfold.
 * Capping the top `ceil(n × (1 − p))` values at their nearest kept neighbour
 * behaves correctly at the small sample sizes this actually runs on.
 *
 * Series shorter than `WINSOR_MIN_N` are returned untouched: three days is
 * not enough to tell a spike from a trend, and early in the month the blend
 * with history carries the estimate anyway.
 */
export function winsorize(values: readonly number[], p: number = WINSOR_Q): number[] {
  const n = values.length;
  if (n < WINSOR_MIN_N) return [...values];
  const k = Math.ceil(n * (1 - p));
  if (k <= 0 || k >= n) return [...values];
  const sorted = [...values].sort((a, b) => a - b);
  const cap = sorted[n - 1 - k];
  return values.map((v) => (v > cap ? cap : v));
}

/** Arithmetic mean; 0 for an empty series. */
export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/** Sample standard deviation (n−1); 0 for fewer than two values. */
export function stdev(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1));
}

/** Median of an ascending array. */
export function median(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// ── Splitting the month ──────────────────────────────────────────

export interface SpendSplit {
  total: number;
  /** Logged by a recurring rule. */
  committed: number;
  /** Everything else — the part you decide. */
  discretionary: number;
}

/** Split what has been logged this month, optionally only through `throughDay`. */
export function splitSpend(
  expenses: readonly Expense[],
  month: number,
  year: number,
  throughDay = Infinity,
): SpendSplit {
  const live = expenses.filter(
    (e) => isLive(e) && e.month === month && e.year === year && e.day <= throughDay,
  );
  const committed = sumMoney(live.filter(isCommitted).map((e) => e.amount));
  const total = sumMoney(live.map((e) => e.amount));
  return { total, committed, discretionary: subMoney(total, committed) };
}

/**
 * Discretionary spend per day of the month, index 0 = day 1. Days with no
 * discretionary spend are 0 rather than missing — they are real evidence
 * about your rate and dropping them was what biased the old factors.
 */
export function getDiscretionaryByDay(
  expenses: readonly Expense[],
  month: number,
  year: number,
): number[] {
  const n = daysIn(month, year);
  const buckets: number[][] = Array.from({ length: n }, () => []);
  for (const e of expenses) {
    if (!isLive(e) || e.month !== month || e.year !== year) continue;
    if (isCommitted(e) || e.day < 1 || e.day > n) continue;
    buckets[e.day - 1].push(e.amount);
  }
  return buckets.map((list) => sumMoney(list));
}

/**
 * How many days of this month are finished.
 *
 * Today is deliberately excluded: it is a partial day, and dividing a
 * part-day's spend by a whole day drags the rate down — worst first thing
 * in the morning, which is when the old forecast was least believable.
 */
export function getCompletedDays(month: number, year: number, now: Date): number {
  const nowMonth = now.getMonth() + 1;
  const nowYear = now.getFullYear();
  if (year < nowYear || (year === nowYear && month < nowMonth)) return daysIn(month, year);
  if (year > nowYear || (year === nowYear && month > nowMonth)) return 0;
  return Math.max(0, now.getDate() - 1);
}

// ── Day-of-week shape ────────────────────────────────────────────

/**
 * Discretionary spend factors by weekday, index 0 = Sunday.
 *
 * Each weekday's rate is its spend divided by the number of CALENDAR DATES
 * with that weekday in the window — including dates you spent nothing — and
 * is compared against the pooled rate over the whole window, not against an
 * average of the seven weekday averages.
 *
 * Each factor is then shrunk toward 1 in proportion to how many times that
 * weekday was actually observed, so two unusual Tuesdays barely move the
 * forecast while twenty are taken seriously.
 */
export function getDayOfWeekFactors(
  expenses: readonly Expense[],
  from: Date,
  to: Date,
  shrinkK: number = DOW_SHRINK_K,
): number[] {
  const spend = [0, 0, 0, 0, 0, 0, 0];
  const days = [0, 0, 0, 0, 0, 0, 0];

  const byDate = new Map<string, number>();
  for (const e of expenses) {
    if (!isLive(e) || isCommitted(e)) continue;
    const key = `${e.year}-${e.month}-${e.day}`;
    byDate.set(key, addMoney(byDate.get(key) ?? 0, e.amount));
  }

  // Walk the calendar, so a date with no spend still counts as an observation.
  const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  while (cursor <= end) {
    const w = cursor.getDay();
    days[w] += 1;
    const key = `${cursor.getFullYear()}-${cursor.getMonth() + 1}-${cursor.getDate()}`;
    spend[w] = addMoney(spend[w], byDate.get(key) ?? 0);
    cursor.setDate(cursor.getDate() + 1);
  }

  const totalSpend = sumMoney(spend);
  const totalDays = days.reduce((s, v) => s + v, 0);
  if (totalDays === 0 || totalSpend <= 0) return [1, 1, 1, 1, 1, 1, 1];

  const pooled = totalSpend / totalDays;
  return days.map((n, w) => {
    if (n === 0) return 1;
    const raw = spend[w] / n / pooled;
    const trust = n / (n + shrinkK);
    return 1 + (raw - 1) * trust;
  });
}

// ── Rates ────────────────────────────────────────────────────────

/** Discretionary spend of a past month, with that month's own length. */
export interface MonthRate {
  month: number;
  year: number;
  discretionary: number;
  days: number;
}

/**
 * Exponentially weighted daily discretionary rate across past months.
 *
 * Each month is divided by its OWN length before averaging. The old code
 * divided every month by a constant 30.44, which skewed February against
 * the 31-day months.
 */
export function getHistoricalDailyRate(
  months: readonly MonthRate[],
  alpha: number = HISTORY_ALPHA,
): number {
  const rates = months.filter((m) => m.days > 0).map((m) => m.discretionary / m.days);
  if (rates.length === 0) return 0;
  let ema = rates[0];
  for (let i = 1; i < rates.length; i++) ema = alpha * rates[i] + (1 - alpha) * ema;
  return roundCurrency(ema);
}

/**
 * Weigh this month against history by how much of it has happened.
 *
 * On day 3 there is little to go on and history carries the estimate; by
 * day 20 this month is the better evidence about itself. The old forecast
 * never made this shift — it used history alone, however far in you were.
 */
export function blendRate(
  current: number,
  historical: number,
  completedDays: number,
  k: number = BLEND_K,
): number {
  if (completedDays <= 0) return historical;
  if (historical <= 0) return current;
  const w = completedDays / (completedDays + k);
  return roundCurrency(w * current + (1 - w) * historical);
}

// ── The forecast ─────────────────────────────────────────────────

export interface MonthForecast {
  /** Logged so far, all of it. */
  spent: number;
  committedSpent: number;
  discretionarySpent: number;
  /** Recurring rules still due this month. Known exactly, so not modelled. */
  committedToCome: number;
  /** Modelled discretionary spend for the rest of the month. */
  discretionaryToCome: number;
  /** spent + committedToCome + discretionaryToCome. */
  projected: number;
  /** 80% interval. The floor is what is already certain. */
  low: number;
  high: number;
  /** Blended discretionary rate per day used for the projection. */
  dailyRate: number;
  /** Whole days left after today. */
  remainingDays: number;
  completedDays: number;
  confidence: "low" | "medium" | "high";
  /** True when history fed the rate; false when it came from this month alone. */
  usedHistory: boolean;
}

export interface ForecastInput {
  expenses: readonly Expense[];
  recurring: readonly RecurringExpense[];
  month: number;
  year: number;
  now?: Date;
  /** Past months' discretionary totals, oldest → newest. */
  history?: readonly MonthRate[];
}

/**
 * Project the month's end total.
 *
 *     projected = spent so far
 *               + recurring still due        (exact — the app knows these)
 *               + Σ over remaining days of   (modelled)
 *                     blended rate × weekday factor
 *
 * Today is handled as a part-day: we expect it to reach `rate × factor`,
 * have already seen some of that, and carry the remainder forward floored
 * at zero. That removes the discontinuity the old model had every midnight.
 */
export function forecastMonth(input: ForecastInput): MonthForecast {
  const { expenses, recurring, month, year } = input;
  const now = input.now ?? new Date();
  const history = input.history ?? [];

  const n = daysIn(month, year);
  const completedDays = getCompletedDays(month, year, now);
  const isCurrent = month === now.getMonth() + 1 && year === now.getFullYear();
  const today = isCurrent ? now.getDate() : completedDays >= n ? n : 0;
  const remainingDays = Math.max(0, n - today);

  const split = splitSpend(expenses, month, year);

  // Committed: read the schedule rather than guessing at it. From tomorrow
  // on, because today's occurrences have either been logged already (and so
  // are in `spent`) or are still to fire today.
  const planned = getPlannedByDay(
    [...recurring],
    [...expenses],
    month,
    year,
    Math.max(1, today),
  );
  const committedToCome = sumMoney(
    Array.from(planned.values()).map((items) => getPlannedTotal(items)),
  );

  // Discretionary rate from this month's completed days, winsorised.
  const byDay = getDiscretionaryByDay(expenses, month, year);
  const completedSeries = byDay.slice(0, completedDays);
  const capped = winsorize(completedSeries);
  const currentRate = roundCurrency(mean(capped));

  const historicalRate = getHistoricalDailyRate(history);
  const usedHistory = historicalRate > 0 && completedDays < 28;
  const dailyRate = blendRate(currentRate, historicalRate, completedDays);

  // Weekday shape. The window is clipped to the data actually supplied —
  // counting days we hold no expenses for as "days you spent nothing" would
  // invent evidence, and callers normally pass one month at a time.
  const windowEnd = new Date(year, month - 1, Math.max(1, completedDays));
  const earliest = earliestDate(expenses);
  const wanted = new Date(year, month - 1, 1);
  wanted.setDate(wanted.getDate() - 56);
  const windowStart = earliest && earliest > wanted ? earliest : wanted;
  const factors =
    windowStart <= windowEnd
      ? getDayOfWeekFactors(expenses, windowStart, windowEnd)
      : [1, 1, 1, 1, 1, 1, 1];

  let modelled = 0;
  for (let d = today + 1; d <= n; d++) {
    const w = new Date(year, month - 1, d).getDay();
    modelled = addMoney(modelled, mulMoney(dailyRate, factors[w]));
  }

  // The rest of today: what we expect it to reach, less what it already has.
  let todayRemainder = 0;
  if (isCurrent && today >= 1 && today <= n) {
    const w = new Date(year, month - 1, today).getDay();
    const expectedToday = mulMoney(dailyRate, factors[w]);
    todayRemainder = Math.max(0, subMoney(expectedToday, byDay[today - 1] ?? 0));
    modelled = addMoney(modelled, todayRemainder);
  }

  const certain = addMoney(split.total, committedToCome);
  const projected = addMoney(certain, modelled);

  // Only the modelled part is uncertain, and it is uncertain in two ways:
  // day-to-day noise, which grows with √D, and uncertainty about the rate
  // itself, which grows with D because an error in the rate is repeated on
  // every remaining day. The second term dominates early in the month and
  // is what an interval built from √D alone leaves out — it was why a first
  // pass produced a band that excluded "this week was a blip" entirely.
  //
  //   Var(sum) = D·σ²  +  D²·σ²/n   →   band = z·σ·√(D + D²/n)
  const sigmaDaily = stdev(capped);
  const modelledDays = remainingDays + (todayRemainder > 0 ? 1 : 0);
  const nEff = Math.max(1, capped.length);
  const spread = Math.sqrt(modelledDays + (modelledDays * modelledDays) / nEff);
  const band = mulMoney(sigmaDaily, Z80 * spread);

  const confidence: MonthForecast["confidence"] =
    completedDays >= 10 && (history.length >= 3 || completedDays >= 20)
      ? "high"
      : completedDays >= 4
        ? "medium"
        : "low";

  return {
    spent: split.total,
    committedSpent: split.committed,
    discretionarySpent: split.discretionary,
    committedToCome,
    discretionaryToCome: modelled,
    projected,
    low: Math.max(certain, subMoney(projected, band)),
    high: addMoney(projected, band),
    dailyRate,
    remainingDays,
    completedDays,
    confidence,
    usedHistory,
  };
}

// ── The spine (the hero bar) ─────────────────────────────────────

export interface MonthSpine {
  budget: number;
  /** Already spent. Drawn solid. */
  spent: number;
  /** Recurring still due. Drawn as an outline — it has not happened yet. */
  committedToCome: number;
  /** Budget left after both. Bare paper. */
  headroom: number;
  /** How far past the budget spent + committed already puts you. */
  overBy: number;
  /** Discretionary budget per remaining day; negative when there is none. */
  freePerDay: number;
}

/**
 * The one bar that answers "where am I".
 *
 * Headroom is what is left after the payments you have already agreed to,
 * which is the number worth seeing — a ₹20,000 balance with ₹18,000 of SIPs
 * due is not ₹20,000 of room.
 */
export function getMonthSpine(
  budget: number,
  spent: number,
  committedToCome: number,
  remainingDays: number,
): MonthSpine {
  const used = addMoney(spent, committedToCome);
  const left = subMoney(budget, used);
  const headroom = Math.max(0, left);
  return {
    budget,
    spent,
    committedToCome,
    headroom,
    overBy: Math.max(0, subMoney(used, budget)),
    freePerDay: remainingDays > 0 ? roundCurrency(left / remainingDays) : left,
  };
}

// ── Comparable rate buckets (what "weekly velocity" should have been) ──

export interface RateBucket {
  index: number;
  label: string;
  fromDay: number;
  toDay: number;
  /** Days of this bucket that have finished — the divisor. */
  days: number;
  total: number;
  /** Spend per completed day. This is what makes buckets comparable. */
  perDay: number;
  /** perDay ÷ daily share. 1.0 is exactly on pace. */
  vsShare: number;
  over: boolean;
  /** False while the bucket is still being lived through. */
  complete: boolean;
}

/**
 * The month in week-shaped buckets, measured as a RATE.
 *
 * The old version compared bucket totals against `budget / 5`, but the fifth
 * bucket of a 31-day month holds three days — it could never be over pace,
 * and comparing its total to a seven-day bucket's was meaningless. Dividing
 * by the days each bucket actually covers makes them all comparable, and
 * turns the reference into a single flat line at the daily share.
 */
export function getRateBuckets(
  expenses: readonly Expense[],
  month: number,
  year: number,
  dailyShare: number,
  now: Date = new Date(),
): RateBucket[] {
  const n = daysIn(month, year);
  // Elapsed days INCLUDING today, unlike the forecast, which excludes it.
  // These buckets are a reading of the weeks so far, so the numerator and
  // denominator have to cover the same day range or an expense logged today
  // would raise the total without raising the divisor. Today's part-day does
  // understate the current bucket slightly; `complete` flags that, and
  // nothing is projected from it.
  const elapsed = (() => {
    const nowMonth = now.getMonth() + 1;
    const nowYear = now.getFullYear();
    if (year < nowYear || (year === nowYear && month < nowMonth)) return n;
    if (year > nowYear || (year === nowYear && month > nowMonth)) return 0;
    return now.getDate();
  })();

  const byDay = new Map<number, number[]>();
  for (const e of expenses) {
    if (!isLive(e) || e.month !== month || e.year !== year) continue;
    const list = byDay.get(e.day) ?? [];
    list.push(e.amount);
    byDay.set(e.day, list);
  }

  const buckets: RateBucket[] = [];
  for (let start = 1, i = 0; start <= n; start += 7, i++) {
    const toDay = Math.min(start + 6, n);
    const amounts: number[] = [];
    for (let d = start; d <= toDay; d++) amounts.push(...(byDay.get(d) ?? []));
    const total = sumMoney(amounts);
    // Count only days that have happened, so an in-progress bucket is not
    // judged as though its unlived days were spent at zero.
    const days = Math.max(0, Math.min(toDay, elapsed) - start + 1);
    const perDay = days > 0 ? roundCurrency(total / days) : 0;
    buckets.push({
      index: i,
      label: `W${i + 1}`,
      fromDay: start,
      toDay,
      days,
      total,
      perDay,
      vsShare: dailyShare > 0 ? perDay / dailyShare : 0,
      over: dailyShare > 0 && perDay > dailyShare,
      complete: elapsed >= toDay,
    });
  }
  return buckets;
}

// ── Outliers ─────────────────────────────────────────────────────

export interface Outlier {
  expense: Expense;
  /** Modified z-score against the category's median. */
  score: number;
  categoryMedian: number;
}

/**
 * Expenses that stand out against their own category.
 *
 * Iglewicz–Hoaglin modified z-score. The important fix over the old version
 * is the fallback: when every amount in a category is identical the MAD is
 * zero, and the old code skipped the category entirely — so three identical
 * ₹120 chai meant a ₹4,000 fourth one went unflagged. The mean absolute
 * deviation covers that case. The threshold is also the conventional 3.5
 * rather than 3.0.
 */
export function detectOutliers(
  expenses: readonly Expense[],
  month: number,
  year: number,
  threshold = 3.5,
  minSample = 4,
): Outlier[] {
  const live = expenses.filter(
    (e) => isLive(e) && e.month === month && e.year === year && !isCommitted(e),
  );

  const byCategory = new Map<CategoryId, Expense[]>();
  for (const e of live) {
    const list = byCategory.get(e.category) ?? [];
    list.push(e);
    byCategory.set(e.category, list);
  }

  const out: Outlier[] = [];
  for (const [, list] of byCategory) {
    if (list.length < minSample) continue;
    const amounts = list.map((e) => e.amount).sort((a, b) => a - b);
    const med = median(amounts);
    const deviations = amounts.map((v) => Math.abs(v - med));
    const mad = median([...deviations].sort((a, b) => a - b));
    const meanAD = mean(deviations);

    for (const e of list) {
      const gap = subMoney(e.amount, med);
      if (gap <= 0) continue;
      const score = mad > 0 ? (0.6745 * gap) / mad : meanAD > 0 ? gap / (1.253314 * meanAD) : 0;
      if (score > threshold) {
        out.push({ expense: e, score: Math.round(score * 100) / 100, categoryMedian: roundCurrency(med) });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// ── Streak ───────────────────────────────────────────────────────

/**
 * Consecutive finished days at or under the daily share, counting back from
 * yesterday.
 *
 * The old `getSpendingStreak` counted days on which you had spent ANYTHING,
 * which read zero every morning and rewarded spending every day — an odd
 * thing for an expense tracker to celebrate. This counts restraint instead,
 * and only over days that are actually finished.
 *
 * The walk stops at the earliest date present in `expenses`: before that,
 * "no spend logged" means "nothing known", not "spent nothing".
 */
export function getUnderShareStreak(
  expenses: readonly Expense[],
  dailyShare: number,
  now: Date = new Date(),
): number {
  if (dailyShare <= 0) return 0;
  const live = expenses.filter(isLive);
  if (live.length === 0) return 0;

  const byDate = new Map<string, number>();
  let earliest = Infinity;
  for (const e of live) {
    const key = `${e.year}-${e.month}-${e.day}`;
    byDate.set(key, addMoney(byDate.get(key) ?? 0, e.amount));
    earliest = Math.min(earliest, Date.UTC(e.year, e.month - 1, e.day));
  }

  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  while (Date.UTC(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()) >= earliest) {
    const key = `${cursor.getFullYear()}-${cursor.getMonth() + 1}-${cursor.getDate()}`;
    if ((byDate.get(key) ?? 0) > dailyShare) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// ── Category ledger ──────────────────────────────────────────────

export interface CategoryRow {
  category: CategoryId;
  total: number;
  /** Share of the month's total, 0–1. */
  share: number;
  /** How much of this category was driven by a recurring rule. */
  committed: number;
  budget: number | null;
  overBudget: boolean;
  /** Fraction of the category budget used; null without a budget. */
  budgetUsed: number | null;
}

/** Categories ranked by spend, with the committed share of each called out. */
export function getCategoryLedger(
  expenses: readonly Expense[],
  month: number,
  year: number,
  categoryBudgets: Record<string, number> = {},
): CategoryRow[] {
  const live = expenses.filter((e) => isLive(e) && e.month === month && e.year === year);
  const monthTotal = sumMoney(live.map((e) => e.amount));

  const byCategory = new Map<CategoryId, Expense[]>();
  for (const e of live) {
    const list = byCategory.get(e.category) ?? [];
    list.push(e);
    byCategory.set(e.category, list);
  }

  const rows: CategoryRow[] = [];
  for (const [category, list] of byCategory) {
    const total = sumMoney(list.map((e) => e.amount));
    const committed = sumMoney(list.filter(isCommitted).map((e) => e.amount));
    const budget = categoryBudgets[category] > 0 ? categoryBudgets[category] : null;
    rows.push({
      category,
      total,
      share: monthTotal > 0 ? total / monthTotal : 0,
      committed,
      budget,
      overBudget: budget !== null && total > budget,
      budgetUsed: budget !== null ? total / budget : null,
    });
  }
  return rows.sort((a, b) => b.total - a.total);
}

// ── Month-over-month ─────────────────────────────────────────────

export interface MonthDelta {
  current: number;
  previous: number;
  /** Signed change; positive means more was spent this month. */
  change: number;
  /** Signed percentage change; null when the previous month was empty. */
  changePct: number | null;
  /** Compares like with like: the same number of days into each month. */
  samePeriod: boolean;
}

/**
 * This month against last.
 *
 * On the 8th, comparing a part-month against a whole one always says
 * "you're spending less" — which is useless. When `throughDay` is given both
 * sides are cut to the same number of days.
 */
export function getMonthDelta(
  currentTotal: number,
  previousExpenses: readonly Expense[],
  previousMonth: number,
  previousYear: number,
  throughDay?: number,
): MonthDelta {
  const cut = throughDay ?? Infinity;
  const previous = sumMoney(
    previousExpenses
      .filter((e) => isLive(e) && e.month === previousMonth && e.year === previousYear && e.day <= cut)
      .map((e) => e.amount),
  );
  const change = subMoney(currentTotal, previous);
  return {
    current: currentTotal,
    previous,
    change,
    changePct: previous > 0 ? (change / previous) * 100 : null,
    samePeriod: throughDay !== undefined,
  };
}
