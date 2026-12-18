/// <reference types="jest" />

import { canAfford } from "@/lib/affordability";
import { getMonthSpine, type MonthForecast } from "@/lib/monthModel";

/** A forecast with only the fields canAfford reads. */
const fc = (over: Partial<MonthForecast> = {}): MonthForecast => ({
  spent: 27259,
  committedSpent: 18000,
  discretionarySpent: 9259,
  committedToCome: 6648,
  discretionaryToCome: 13980,
  projected: 48347,
  low: 42787,
  high: 53906,
  dailyRate: 699,
  remainingDays: 20,
  spendDays: 21,
  completedDays: 11,
  confidence: "high",
  usedHistory: true,
  ...over,
});

/** December 2026 on the evening of the 11th, as the demo runs it. */
const december = (over: Partial<MonthForecast> = {}) => {
  const forecast = fc(over);
  const spine = getMonthSpine(55000, forecast.spent, forecast.committedToCome, forecast.remainingDays);
  return { forecast, spine, month: 12, year: 2026 };
};

describe("canAfford", () => {
  test("a small buy leaves the usual pace intact", () => {
    const a = canAfford({ amount: 2500, ...december(), typicalMonthlySurplus: 6200 });
    expect(a.verdict).toBe("comfortable");
    expect(a.headroom).toBe(21093);
    expect(a.headroomAfter).toBe(18593);
    expect(a.overBy).toBe(0);
    expect(a.waitMonths).toBe(0);
    expect(a.affordableFrom).toBeNull();
  });

  test("a buy that fits but squeezes the rest of the month is tight", () => {
    const a = canAfford({ amount: 18000, ...december(), typicalMonthlySurplus: 6200 });
    expect(a.verdict).toBe("tight");
    // It fits: headroom never goes negative.
    expect(a.headroomAfter).toBe(3093);
    expect(a.overBy).toBe(0);
    // But ₹155 a day against a ₹699 habit is the part worth saying out loud.
    expect(a.freePerDayAfter).toBeLessThan(a.usualPerDay);
    expect(a.waitMonths).toBe(2);
    expect(a.affordableFrom).toEqual({ month: 2, year: 2027 });
  });

  test("a buy past the budget is over, and says by how much", () => {
    const a = canAfford({ amount: 45000, ...december(), typicalMonthlySurplus: 6200 });
    expect(a.verdict).toBe("over");
    expect(a.headroomAfter).toBe(0);
    expect(a.overBy).toBe(23907);
    expect(a.freePerDayAfter).toBeLessThan(0);
  });

  test("the comfortable line is headroom less the pace the month still needs", () => {
    const { forecast, spine, month, year } = december();
    const a = canAfford({ amount: 1, forecast, spine, month, year });
    // headroom 21093 − (the ₹699 pace × 20 days left) = 7113.
    expect(a.comfortableToday).toBe(7113);
    // Anything at or under that line is comfortable; a rupee over is not.
    expect(canAfford({ amount: a.comfortableToday, forecast, spine, month, year }).verdict).toBe("comfortable");
    expect(canAfford({ amount: a.comfortableToday + 1, forecast, spine, month, year }).verdict).toBe("tight");
  });

  test("waiting is only offered when ordinary months leave something over", () => {
    const d = december();
    // A month that spends everything cannot fund a wait, however long.
    expect(canAfford({ amount: 18000, ...d, typicalMonthlySurplus: 0 }).waitMonths).toBe(0);
    expect(canAfford({ amount: 18000, ...d, typicalMonthlySurplus: -500 }).affordableFrom).toBeNull();
    // A fatter surplus brings the date closer.
    expect(canAfford({ amount: 18000, ...d, typicalMonthlySurplus: 12000 }).waitMonths).toBe(1);
  });

  test("with no surplus figure given, this month's own surplus stands in", () => {
    const d = december();
    const a = canAfford({ amount: 18000, ...d });
    expect(a.expectedSurplus).toBe(55000 - 48347);
    expect(a.waitMonths).toBe(Math.ceil((18000 - a.comfortableToday) / a.expectedSurplus));
  });

  test("the wait date crosses into the next year", () => {
    const a = canAfford({ amount: 45000, ...december(), typicalMonthlySurplus: 6200 });
    expect(a.waitMonths).toBe(7);
    expect(a.affordableFrom).toEqual({ month: 7, year: 2027 });
  });

  test("the last day of the month divides by nothing", () => {
    const d = december({ remainingDays: 0 });
    const a = canAfford({ amount: 2000, ...d });
    expect(Number.isFinite(a.freePerDayAfter)).toBe(true);
    expect(a.comfortableToday).toBe(a.headroom);
  });

  test("a first month with no spending pattern yet still answers", () => {
    const d = december({ dailyRate: 0 });
    const a = canAfford({ amount: 2000, ...d });
    expect(a.daysOfSpending).toBe(0);
    expect(a.comfortableToday).toBe(a.headroom);
    expect(a.verdict).toBe("comfortable");
  });
});

describe("first month", () => {
  // 17 Dec: nothing logged yet, ₹17,000 of fixed costs still to come, 20 days counted.
  const forecast = fc({ spent: 0, committedSpent: 0, discretionarySpent: 0, committedToCome: 17000, dailyRate: 0, remainingDays: 19, spendDays: 20, projected: 17000, completedDays: 0, usedHistory: false });
  const spine = getMonthSpine(55000, 0, 17000, 20);
  const month = { month: 12, year: 2026 };

  test("a big buy is not 'comfortable' just because no pace is known yet", () => {
    const a = canAfford({ amount: 20000, forecast, spine, ...month, firstMonth: true });
    expect(a.verdict).toBe("tight");
    expect(a.paceIsNumber).toBe(true);
    expect(a.usualPerDay).toBe(Math.floor(spine.freePerDay));
  });
  test("a buy that fits in today's number is comfortable", () => {
    const small = Math.floor(spine.freePerDay);
    expect(canAfford({ amount: small, forecast, spine, ...month, firstMonth: true }).verdict).toBe("comfortable");
    expect(canAfford({ amount: small + 1000, forecast, spine, ...month, firstMonth: true }).verdict).toBe("tight");
  });
  test("more than the month holds is still over", () => {
    expect(canAfford({ amount: 40000, forecast, spine, ...month, firstMonth: true }).verdict).toBe("over");
  });
  test("without the flag the old answer stands (later months are unchanged)", () => {
    const a = canAfford({ amount: 20000, forecast, spine, ...month });
    expect(a.verdict).toBe("comfortable");
    expect(a.paceIsNumber).toBe(false);
  });
  test("a known pace above today's number is kept", () => {
    const a = canAfford({ amount: 5000, forecast: { ...forecast, dailyRate: 3000 }, spine, ...month, firstMonth: true });
    expect(a.paceIsNumber).toBe(false);
    expect(a.usualPerDay).toBe(3000);
  });
});
