/**
 * What the app says in a notification, and when a budget alert is due.
 *
 * The voice is the app's own: the month is paper you write on, today has
 * a figure, a wish either fits or waits for its month. Short, plain, and
 * always ending on what the number means for the days left — never a
 * scolding, never a percentage without the money beside it.
 *
 * Every figure here comes from the same model the Month screen draws
 * (`forecastMonth` + `getMonthSpine`), so a push never disagrees with the
 * screen it opens. The module is pure — no React, no Dexie, no Prisma — so
 * the push cron and the tests run exactly the same code.
 *
 * Budget alerts are once-per-month events. `pickBudgetAlert` is handed the
 * ids already sent for the month and returns at most one new alert, plus the
 * ids that alert makes redundant ("you've gone over" settles "you're heading
 * over" and "75% used"), so a month produces at most three budget pushes and
 * usually one.
 */

import type { Expense, RecurringExpense, WishItem } from "@/types";
import { judgeWish, savedFor, sortVerdicts, typicalMonthlySurplus, monthName as wishMonthName, type MonthContext, type WishVerdict } from "@/lib/wishlist";
import { addMoney, subMoney, sumMoney } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";
import { getEvenDailyShare, getPlannedByDay } from "@/lib/dayLedger";
import {
  forecastMonth,
  getMonthSpine,
  splitSpend,
  type MonthForecast,
  type MonthRate,
  type MonthSpine,
} from "@/lib/monthModel";

// ── Budget ──────────────────────────────────────────────────────────

export interface BudgetSettings {
  salary: number;
  monthlyBudgets?: Record<string, number> | null;
  rolloverEnabled?: boolean;
  rolloverHistory?: Record<string, number> | null;
}

export function monthKeyOf(month: number, year: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * The month's budget exactly as the app resolves it: a positive per-month
 * override, else the salary, plus last month's positive rollover when on.
 */
export function resolveMonthBudget(s: BudgetSettings, month: number, year: number): number {
  const override = s.monthlyBudgets?.[monthKeyOf(month, year)];
  const base = override !== undefined && Number(override) > 0 ? Number(override) : Number(s.salary) || 0;
  if (!s.rolloverEnabled || !s.rolloverHistory) return base;
  const pm = month === 1 ? 12 : month - 1;
  const py = month === 1 ? year - 1 : year;
  const carried = Number(s.rolloverHistory[monthKeyOf(pm, py)] ?? 0);
  return addMoney(base, Math.max(0, carried));
}

// ── The month, read once ────────────────────────────────────────────

export interface MonthPicture {
  month: number;
  year: number;
  monthLabel: string;
  budget: number;
  dailyShare: number;
  forecast: MonthForecast;
  spine: MonthSpine;
}

export interface PictureInput {
  /** Any span of expenses; only this month's and the history months' are used. */
  expenses: readonly Expense[];
  recurring: readonly RecurringExpense[];
  budget: number;
  month: number;
  year: number;
  /** Wall-clock time in the user's zone, as a local Date. */
  now: Date;
  /** How many earlier months feed the rate. The Month screen uses 6. */
  lookback?: number;
}

export function monthName(month: number): string {
  return new Intl.DateTimeFormat("en", { month: "long" }).format(new Date(2000, month - 1, 1));
}

function daysIn(month: number, year: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Past months' discretionary totals, oldest → newest. Months with no entries
 * are left out: they are months before the user started (or a gap in
 * tracking), not months of spending nothing, and counting them as zero drags
 * a new user's forecast far below what they actually spend.
 */
export function buildHistory(
  expenses: readonly Expense[],
  month: number,
  year: number,
  lookback = 6,
): MonthRate[] {
  const out: MonthRate[] = [];
  for (let i = lookback; i >= 1; i--) {
    const d = new Date(year, month - 1 - i, 1);
    const m = d.getMonth() + 1;
    const y = d.getFullYear();
    const has = expenses.some((e) => e.month === m && e.year === y && !e.deletedAt);
    if (!has) continue;
    out.push({ month: m, year: y, discretionary: splitSpend(expenses, m, y).discretionary, days: daysIn(m, y) });
  }
  return out;
}

export function buildMonthPicture(input: PictureInput): MonthPicture {
  const { expenses, recurring, budget, month, year, now } = input;
  const thisMonth = expenses.filter((e) => e.month === month && e.year === year);
  const forecast = forecastMonth({
    expenses: thisMonth,
    recurring,
    month,
    year,
    now,
    history: buildHistory(expenses, month, year, input.lookback ?? 6),
  });
  return {
    month,
    year,
    monthLabel: monthName(month),
    budget,
    dailyShare: getEvenDailyShare(budget, daysIn(month, year)),
    forecast,
    spine: getMonthSpine(budget, forecast.spent, forecast.committedToCome, forecast.remainingDays),
  };
}

// ── Wording helpers ─────────────────────────────────────────────────

/** Money for a sentence: whole units, the user's own currency format. */
export function moneyText(amount: number, currency: string): string {
  return formatCurrency(Math.round(amount), currency);
}

/**
 * A forecast is an estimate; print it like one. ₹46,237 → ₹46,200,
 * $2,437 → $2,440, ₹12,43,500 → ₹12,44,000.
 */
export function roughly(amount: number): number {
  const a = Math.abs(amount);
  const step = a >= 100_000 ? 1000 : a >= 10_000 ? 100 : 10;
  return Math.round(amount / step) * step;
}

function days(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

/** Days still to come, counting today — what a person means by "days left". */
function daysLeft(f: MonthForecast): number {
  return f.remainingDays + 1;
}

// ── Budget alerts ───────────────────────────────────────────────────

export type BudgetAlertId = "over" | "pace-over" | "spent-75";

export interface ComposedPush {
  title: string;
  body: string;
  tag: string;
  url: string;
  type: string;
}

/**
 * The same notification with no figures in it, for people who do not want
 * amounts on a Lock Screen someone else can read. It says what kind of
 * news there is; the numbers are one tap away, behind the lock.
 */
export function withoutAmounts(c: ComposedPush): ComposedPush {
  switch (c.type) {
    case "evening-reminder":
      return c.title === NOTHING_TODAY ? c : { ...c, title: "Today, added up", body: "Open the app to see how the day went." };
    case "weekly-digest":
      return { ...c, title: "Your week on paper", body: "The week is added up, and the month's pace with it." };
    case "smart-nudge":
      return { ...c, title: "Today's figure is ready", body: "What today can hold, worked out for the days left." };
    case "bill-reminder":
      return { ...c, title: "A bill is due tomorrow", body: "It is already counted in today's figure." };
    case "budget-alert":
      return { ...c, title: "News about this month", body: "Open the app to see where the month stands." };
    case "wish-fits":
      return { ...c, title: "Something on your wishlist fits", body: "Open your wishlist to see which." };
    default:
      return { ...c, title: "ExpenStream", body: "There is something new." };
  }
}

export interface BudgetAlert extends ComposedPush {
  id: BudgetAlertId;
  /** Ids to record as sent along with this one. */
  settles: BudgetAlertId[];
}

/** One tag per alert per month: the OS replaces rather than stacks, and the server dedupes on it. */
export function budgetAlertTag(id: BudgetAlertId, month: number, year: number): string {
  return `budget-${id}-${monthKeyOf(month, year)}`;
}

/**
 * The single most important budget alert not yet sent this month, or null.
 *
 *  over       spent has passed the budget                     (any day)
 *  pace-over  spent + bills due + the low end of the forecast
 *             already clears the budget                       (from day 4)
 *  spent-75   three quarters of the budget is spent           (any day)
 *
 * "pace-over" waits for the 80% interval's *floor* to clear the budget, so
 * it only fires when going over is the likely outcome — not on a noisy week
 * where the middle estimate happens to poke above the line.
 */
export function pickBudgetAlert(
  p: MonthPicture,
  currency: string,
  sent: ReadonlySet<string>,
): BudgetAlert | null {
  const { budget, forecast: f, spine, monthLabel: mon } = p;
  if (budget <= 0) return null;
  const $ = (n: number) => moneyText(n, currency);

  const isOver = f.spent > budget;
  const pace = f.confidence !== "low" && f.remainingDays > 0 && f.low > budget;
  const at75 = f.spent >= budget * 0.75;
  const make = (id: BudgetAlertId, title: string, body: string, settles: BudgetAlertId[]): BudgetAlert => ({
    id,
    title,
    body,
    settles,
    tag: budgetAlertTag(id, p.month, p.year),
    url: "/analytics",
    type: "budget-alert",
  });

  if (isOver && !sent.has("over")) {
    const by = subMoney(f.spent, budget);
    const rest = f.remainingDays > 0 ? `, with ${days(daysLeft(f))} to go` : "";
    const bills = f.committedToCome > 0 ? ` ${$(f.committedToCome)} of bills is still to come.` : "";
    return make(
      "over",
      `${mon} has gone over`,
      `${$(by)} past your ${$(budget)}${rest}.${bills}`,
      ["over", "pace-over", "spent-75"],
    );
  }

  if (!isOver && pace && !sent.has("pace-over")) {
    const certain = addMoney(f.spent, f.committedToCome);
    let body: string;
    if (certain > budget) {
      // Not a forecast any more: the bills alone take it over.
      body = `${$(f.spent)} spent and ${$(f.committedToCome)} of bills still to come already takes ${mon} ${$(subMoney(certain, budget))} past ${$(budget)}.`;
    } else {
      const end = roughly(f.projected);
      const over = roughly(subMoney(f.projected, budget));
      const room =
        spine.freePerDay > 0
          ? ` Keeping to ${$(spine.freePerDay)} a day brings it back inside.`
          : "";
      body = `At this pace it ends near ${$(end)} — about ${$(over)} past your ${$(budget)}.${room}`;
    }
    return make("pace-over", `${mon} is heading over`, body, at75 ? ["pace-over", "spent-75"] : ["pace-over"]);
  }

  if (at75 && !sent.has("spent-75")) {
    const pct = Math.min(99, Math.floor((100 * f.spent) / budget));
    const lead = `${$(f.spent)} of ${$(budget)}, with ${days(daysLeft(f))} to go.`;
    let tail = "";
    if (f.confidence !== "low" && f.remainingDays > 0) {
      if (f.high <= budget) {
        tail = ` On track to finish near ${$(roughly(f.projected))} — inside.`;
      } else if (f.projected <= budget) {
        tail = ` Likely to finish near ${$(roughly(f.projected))}, close to the line.`;
      } else {
        const room = spine.freePerDay > 0 ? ` ${$(spine.freePerDay)} a day keeps it inside.` : "";
        tail = ` At this pace it ends near ${$(roughly(f.projected))}.${room}`;
      }
    }
    return make("spent-75", `${pct}% of ${mon} is spent`, lead + tail, ["spent-75"]);
  }

  return null;
}

// ── Scheduled messages ──────────────────────────────────────────────

function isLive(e: Expense): boolean {
  return !e.deletedAt;
}

/** The evening title when nothing was logged; kept as-is even with amounts hidden. */
export const NOTHING_TODAY = "Nothing on paper today";

/** Evening reminder: what today came to and what it does to the days left, or a nudge to log it. */
export function composeEvening(p: MonthPicture, today: number, expenses: readonly Expense[], currency: string): ComposedPush {
  const $ = (n: number) => moneyText(n, currency);
  const todays = expenses.filter((e) => isLive(e) && e.year === p.year && e.month === p.month && e.day === today);
  const total = sumMoney(todays.map((e) => e.amount));
  const base = { tag: `evening-reminder-${monthKeyOf(p.month, p.year)}-${String(today).padStart(2, "0")}`, url: "/", type: "evening-reminder" };

  if (todays.length === 0) {
    return {
      ...base,
      title: NOTHING_TODAY,
      body: "Spent something? Log it now — tomorrow's figure is worked out from today's.",
    };
  }
  const entries = todays.length === 1 ? "1 entry" : `${todays.length} entries`;
  let compare = "";
  if (p.dailyShare > 0) {
    const diff = subMoney(p.dailyShare, total);
    const rest = p.forecast.remainingDays > 0;
    compare =
      diff === 0
        ? ` — exactly your ${$(p.dailyShare)} day.`
        : diff > 0
          ? ` — ${$(diff)} under your ${$(p.dailyShare)} day.${rest ? " It spreads over the days left." : ""}`
          : ` — ${$(-diff)} over your ${$(p.dailyShare)} day.${rest ? " The days left take a little less." : ""}`;
  } else {
    compare = ".";
  }
  return { ...base, title: `Today came to ${$(total)}`, body: `${entries}${compare}` };
}

/** Sunday digest: this week against last, and where the month is heading. */
export function composeWeekly(
  p: MonthPicture,
  expenses: readonly Expense[],
  now: Date,
  currency: string,
  wishes: readonly WishVerdict[] = [],
): ComposedPush {
  const $ = (n: number) => moneyText(n, currency);
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const t = dayStart(now);
  const DAY = 86_400_000;
  const inRange = (e: Expense, from: number, to: number) => {
    const at = new Date(e.year, e.month - 1, e.day).getTime();
    return at > from && at <= to;
  };
  const live = expenses.filter(isLive);
  const thisWeek = sumMoney(live.filter((e) => inRange(e, t - 7 * DAY, t)).map((e) => e.amount));
  const lastWeek = sumMoney(live.filter((e) => inRange(e, t - 14 * DAY, t - 7 * DAY)).map((e) => e.amount));

  let first = `${$(thisWeek)} this week`;
  if (lastWeek > 0) {
    const d = subMoney(thisWeek, lastWeek);
    first += d === 0 ? ", the same as last week" : `, ${$(Math.abs(d))} ${d > 0 ? "more" : "less"} than the week before`;
  }
  first += ".";

  const f = p.forecast;
  let second: string;
  if (p.budget <= 0 || f.confidence === "low" || f.remainingDays === 0) {
    second = ` ${p.monthLabel} so far: ${$(f.spent)}${p.budget > 0 ? ` of ${$(p.budget)}` : ""}.`;
  } else if (f.projected <= p.budget) {
    second = ` ${p.monthLabel} is on pace for about ${$(roughly(f.projected))} of ${$(p.budget)}.`;
  } else {
    second = ` ${p.monthLabel} is on pace for about ${$(roughly(f.projected))}, ${$(roughly(subMoney(f.projected, p.budget)))} over ${$(p.budget)}.`;
  }
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return {
    title: "Your week on paper",
    body: first + second + wishLine(wishes, now),
    tag: `weekly-digest-${ymd}`,
    url: "/analytics",
    type: "weekly-digest",
  };
}

/** Morning: today's room, the same per-day figure the Month screen shows. */
export function composeMorning(p: MonthPicture, now: Date, currency: string): ComposedPush | null {
  const f = p.forecast;
  if (p.budget <= 0 || p.spine.overBy > 0 || p.spine.freePerDay <= 0 || f.remainingDays === 0) return null;
  const $ = (n: number) => moneyText(n, currency);
  const bills = f.committedToCome > 0 ? ` ${$(f.committedToCome)} of bills is already set aside.` : "";
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return {
    title: `${$(p.spine.freePerDay)} is yours today`,
    body: `That keeps ${p.monthLabel} inside, with ${days(f.remainingDays)} after today.${bills}`,
    tag: `smart-nudge-morning-${ymd}`,
    url: "/",
    type: "smart-nudge",
  };
}

/**
 * Recurring payments due tomorrow, in the user's own calendar — including
 * across a month end — skipping any already logged.
 */
export function composeBills(
  recurring: readonly RecurringExpense[],
  expenses: readonly Expense[],
  now: Date,
  currency: string,
): ComposedPush[] {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const m = tomorrow.getMonth() + 1;
  const y = tomorrow.getFullYear();
  const d = tomorrow.getDate();
  const items =
    getPlannedByDay([...recurring], expenses.filter((e) => e.month === m && e.year === y), m, y, d).get(d) ?? [];
  const ymd = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return items.map(({ recurring: r }) => {
    const amount = formatCurrency(r.amount, currency);
    const what = r.remark?.trim() || "A repeating payment";
    // A wishlist share reads as what it is, not as a bill.
    const putBy = what.startsWith("Put by · ") ? what.slice("Put by · ".length) : null;
    return {
      title: putBy ? `Tomorrow ${amount} goes by for ${putBy}` : `Due tomorrow: ${what}`,
      body: putBy ? "Your share toward it. Already counted in today's figure." : `${amount}. It's already counted in today's figure.`,
      tag: `bill-reminder-${r.id}-${ymd}`,
      url: "/",
      type: "bill-reminder",
    };
  });
}

// ── The wishlist ────────────────────────────────────────────────────

/**
 * The month as the wishlist weighs things against it: this month's
 * picture, and what an ordinary past month has left over. The same
 * MonthContext the app builds in useMonthContext, from the same model.
 */
export function wishContext(
  p: MonthPicture,
  expenses: readonly Expense[],
  budgetOf: (month: number, year: number) => number,
  lookback = 6,
): MonthContext {
  const past: { budget: number; total: number; count: number }[] = [];
  for (let i = lookback; i >= 1; i--) {
    const d = new Date(p.year, p.month - 1 - i, 1);
    const m = d.getMonth() + 1;
    const y = d.getFullYear();
    const rows = expenses.filter((e) => e.month === m && e.year === y && !e.deletedAt);
    past.push({ budget: budgetOf(m, y), total: sumMoney(rows.map((e) => e.amount)), count: rows.length });
  }
  return { spine: p.spine, forecast: p.forecast, month: p.month, year: p.year, typicalMonthlySurplus: typicalMonthlySurplus(past) };
}

/** Every wish, answered against the month, nearest first. */
export function judgeWishes(items: readonly WishItem[], ctx: MonthContext): WishVerdict[] {
  return sortVerdicts(items.map((i) => judgeWish(i, ctx)));
}

/** One tag per wish per month: told once a month at most, and the server dedupes on it. */
export function wishTag(id: string, month: number, year: number): string {
  return `wish-fits-${id}-${monthKeyOf(month, year)}`;
}

/**
 * The wish to tell someone about this morning, if any: the first one that
 * fits today and has not been told about this month. One a day at most —
 * a wishlist that pings five times in a morning stops being read.
 */
export function pickWishAlert(
  verdicts: readonly WishVerdict[],
  p: MonthPicture,
  currency: string,
  sentTags: ReadonlySet<string>,
  now: Date,
  expenses: readonly Expense[] = [],
): ComposedPush | null {
  const $ = (n: number) => moneyText(n, currency);
  // Something saved up for, now all put by, comes first.
  const paid = verdicts.find(
    (x) => x.item.plan && savedFor(x.item, expenses) >= x.item.amount && !sentTags.has(wishTag(`${x.item.id}-paid`, p.month, p.year)),
  );
  if (paid) {
    return {
      title: `Paid for: ${paid.item.name}`,
      body: `All ${$(paid.item.amount)} is put by. It's yours — go and get it.`,
      tag: wishTag(`${paid.item.id}-paid`, p.month, p.year),
      url: "/wishlist",
      type: "wish-fits",
    };
  }
  const v = verdicts.find((x) => x.fold === "go" && !x.item.plan && !sentTags.has(wishTag(x.item.id, p.month, p.year)));
  if (!v) return null;
  const after = Math.max(0, Math.floor(v.answer.freePerDayAfter));
  const since = new Date(v.item.addedAt);
  const waited =
    since.getFullYear() * 12 + since.getMonth() < now.getFullYear() * 12 + now.getMonth()
      ? ` On your wishlist since ${since.toLocaleString("en", { month: "long" })}.`
      : "";
  const leaves = p.forecast.remainingDays > 0 ? `${$(v.item.amount)} still leaves you ${$(after)} a day.` : `${$(v.item.amount)} fits in what is left of ${p.monthLabel}.`;
  return {
    // "Yours today", not "<name> fits": a name can be plural ("Headphones").
    title: `Yours today: ${v.item.name}`,
    body: leaves + waited,
    tag: wishTag(v.item.id, p.month, p.year),
    url: "/wishlist",
    type: "wish-fits",
  };
}

/** The weekly digest's last line: the next thing on the wishlist and when it fits. */
function wishLine(verdicts: readonly WishVerdict[], now: Date): string {
  const next = verdicts[0];
  if (!next) return "";
  if (next.fold === "go") return ` Yours today, from your wishlist: ${next.item.name}.`;
  if (next.answer.affordableFrom) return ` Next on your wishlist: ${next.item.name}, from ${wishMonthName(next.answer.affordableFrom, now)}.`;
  return "";
}
