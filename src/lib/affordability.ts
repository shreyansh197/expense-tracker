/**
 * "Can I afford this?"
 *
 * The month model already knows what is left after the payments you have
 * agreed to (`getMonthSpine`) and the pace you are spending at
 * (`forecastMonth`). A purchase is just a hypothetical expense: add it to
 * what is spent, run the same spine again, and compare the two pictures.
 *
 * Nothing here recommends a product or an investment. It is arithmetic
 * about the person's own money: what it costs them, and when it stops
 * costing them anything.
 */

import { todayFigures } from "./todayNumber";
import { roundCurrency } from "./calculations";
import { addMoney, subMoney } from "./money";
import { getMonthSpine, type MonthForecast, type MonthSpine } from "./monthModel";

export type AffordVerdict = "comfortable" | "tight" | "over";

export interface AffordInput {
  /** What the person wants to buy. */
  amount: number;
  /** This month as it stands, from getMonthSpine. */
  spine: MonthSpine;
  /** This month's projection, from forecastMonth. */
  forecast: MonthForecast;
  /** The month being looked at, 1-12, and its year. */
  month: number;
  year: number;
  /**
   * What a whole ordinary month tends to leave over. Pass the average of
   * `settings.rolloverHistory` where there is some; otherwise leave it out
   * and the current month's expected surplus stands in for it.
   */
  typicalMonthlySurplus?: number;
  /** No earlier month has anything logged: the pace is not known yet. */
  firstMonth?: boolean;
  /**
   * Today as Today shows it (lib/todayNumber): what is left today, what is
   * free, and the days left with today in. Given, "go ahead" means the
   * purchase fits in what is left today — the number on Today — and the
   * answer says what Today would show after it.
   */
  today?: { left: number; free: number; daysCounted: number };
}

export interface AffordAnswer {
  verdict: AffordVerdict;
  amount: number;
  /** Room before and after the purchase. */
  headroom: number;
  headroomAfter: number;
  /** Discretionary room per remaining day, before and after. */
  freePerDay: number;
  freePerDayAfter: number;
  /** The pace the month is actually running at. */
  usualPerDay: number;
  /** True when `usualPerDay` is today's number, because the pace is not known yet (a first month). */
  paceIsNumber?: boolean;
  /** The largest purchase today that still leaves the usual pace intact. */
  comfortableToday: number;
  /** How far past the budget the purchase puts the month. 0 when it fits. */
  overBy: number;
  /** The purchase in days of ordinary spending. */
  daysOfSpending: number;
  /** What the month is on course to leave over, before this purchase. */
  expectedSurplus: number;
  /** Whole months to wait before it is comfortable. 0 when it already is. */
  waitMonths: number;
  /** Months to wait, when waiting is what the numbers support. */
  affordableFrom: { month: number; year: number } | null;
  /** With `today` given: left today now and after this, and tomorrow's number after this (Today's own figures). */
  leftToday?: number;
  leftTodayAfter?: number;
  tomorrowAfter?: number;
}

/** A purchase this small is noise; don't make a person think about it. */
const TRIVIAL = 1;

export function canAfford(input: AffordInput): AffordAnswer {
  const { amount, spine, forecast } = input;
  const { remainingDays } = forecast;

  // The purchase as the spine sees it: one more rupee already spent.
  const after = getMonthSpine(
    spine.budget,
    addMoney(spine.spent, amount),
    spine.committedToCome,
    forecast.spendDays,
  );

  // The pace the month is running at. `dailyRate` is the blended
  // discretionary rate the forecast already projects the rest of the month
  // with, so it is the person's own normal, not an average of strangers.
  //
  // In a first month the habit is not known yet (and the days before the
  // start look like zero spending), so the pace the rest of the month needs
  // is at least today's number: "comfortable" then means it fits in today.
  const number = Math.max(0, Math.floor(spine.freePerDay));
  const paceIsNumber = !!input.firstMonth && number > forecast.dailyRate;
  const usualPerDay = paceIsNumber ? number : forecast.dailyRate;
  // What the rest of the month is held back for: the usual pace, but never
  // more than the month can actually hold a day. Someone already spending
  // past their number would otherwise be told a ₹300 coffee must wait a
  // month — the pace is the problem there, not the coffee. Capped, a
  // purchase that fits in today's number is "go ahead".
  const reservePerDay = paceIsNumber ? number : Math.min(usualPerDay, Math.max(0, spine.freePerDay));
  const needed = roundCurrency(reservePerDay * remainingDays);

  // Spend this much today and the remaining days still hold the usual pace.
  // With Today's own figures, it is simply what is left today: "go ahead"
  // never says yes to something Today would then show as over.
  const today = input.today;
  const comfortableToday = today
    ? Math.max(0, Math.min(today.left, spine.headroom))
    : Math.max(0, subMoney(spine.headroom, needed));
  const expectedSurplus = subMoney(spine.budget, forecast.projected);

  const verdict: AffordVerdict =
    amount > spine.headroom ? "over" : amount <= comfortableToday ? "comfortable" : "tight";

  // Waiting only helps when ordinary months leave something over: a month
  // has a fixed budget, so moving a purchase from the 11th to the 20th
  // frees nothing. What frees it is the next month's room.
  // In a first month with no past month to go by, the projection has no
  // pace in it (nothing logged yet looks like spending nothing), so its
  // "surplus" is the whole month's room: no date is promised from that.
  const perMonth = input.typicalMonthlySurplus ?? (paceIsNumber ? 0 : expectedSurplus);
  const short = subMoney(amount, comfortableToday);
  let waitMonths = 0;
  if (short > TRIVIAL && perMonth > TRIVIAL) {
    waitMonths = Math.ceil(short / perMonth);
  }

  return {
    verdict,
    amount,
    headroom: spine.headroom,
    headroomAfter: after.headroom,
    freePerDay: spine.freePerDay,
    freePerDayAfter: after.freePerDay,
    usualPerDay,
    paceIsNumber,
    comfortableToday,
    overBy: after.overBy,
    daysOfSpending: usualPerDay > 0 ? Math.round((amount / usualPerDay) * 10) / 10 : 0,
    expectedSurplus,
    waitMonths,
    affordableFrom: waitMonths > 0 ? addMonths(input.month, input.year, waitMonths) : null,
    ...(today
      ? {
          leftToday: today.left,
          leftTodayAfter: subMoney(today.left, amount),
          tomorrowAfter: todayFigures(subMoney(today.free, amount), 0, today.daysCounted).tomorrow,
        }
      : {}),
  };
}

/** The month `n` months after this one. */
function addMonths(month: number, year: number, n: number): { month: number; year: number } {
  const zero = month - 1 + n;
  return { month: (zero % 12) + 1, year: year + Math.floor(zero / 12) };
}
