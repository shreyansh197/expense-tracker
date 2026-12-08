/// <reference types="jest" />
import type { Expense, RecurringExpense } from "@/types";
import {
  quantile,
  winsorize,
  mean,
  stdev,
  median,
  isCommitted,
  splitSpend,
  getDiscretionaryByDay,
  getCompletedDays,
  getDayOfWeekFactors,
  getHistoricalDailyRate,
  blendRate,
  forecastMonth,
  getMonthSpine,
  getRateBuckets,
  detectOutliers,
  getUnderShareStreak,
  getCategoryLedger,
  getMonthDelta,
} from "@/lib/monthModel";

// December 2026: the 1st is a Tuesday, 31 days.
const M = 12;
const Y = 2026;

let seq = 0;
function ex(day: number, amount: number, opts: Partial<Expense> = {}): Expense {
  seq += 1;
  return {
    id: `e${seq}`,
    category: "eat-out",
    amount,
    day,
    month: M,
    year: Y,
    createdAt: Date.UTC(Y, M - 1, day, 10),
    updatedAt: 0,
    deletedAt: null,
    deviceId: "d",
    ...opts,
  };
}

function rec(id: string, day: number, amount: number, extra: Partial<RecurringExpense> = {}): RecurringExpense {
  return {
    id,
    category: "sip-nps",
    amount,
    day,
    remark: id,
    frequency: "monthly",
    active: true,
    createdAt: Date.UTC(2026, 0, 1),
    ...extra,
  };
}

describe("statistics helpers", () => {
  test("quantile interpolates between neighbours", () => {
    expect(quantile([0, 10], 0.5)).toBe(5);
    expect(quantile([0, 10, 20, 30], 0)).toBe(0);
    expect(quantile([0, 10, 20, 30], 1)).toBe(30);
    expect(quantile([], 0.5)).toBe(0);
    expect(quantile([7], 0.9)).toBe(7);
  });

  test("winsorize pulls the top down to its nearest kept neighbour", () => {
    const v = [10, 10, 10, 10, 10, 10, 10, 10, 10, 1000];
    expect(winsorize(v, 0.9)).toEqual([10, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
  });

  // Regression: taking the interpolated 95th percentile of seven values
  // landed most of the way inside the outlier, so the cap barely bit.
  test("winsorize bites at the small sample sizes it actually runs on", () => {
    const w = winsorize([500, 500, 50500, 500, 500, 500, 500]);
    expect(Math.max(...w)).toBe(500);
    expect(mean(w)).toBe(500);
  });

  test("winsorize leaves a series too short to judge alone", () => {
    expect(winsorize([10, 5000])).toEqual([10, 5000]);
    expect(winsorize([10, 20, 5000])).toEqual([10, 20, 5000]);
  });

  test("winsorize only trims the top as the series grows", () => {
    const v = Array.from({ length: 30 }, (_, i) => (i < 28 ? 100 : 9000));
    const w = winsorize(v);
    expect(w.filter((x) => x === 9000)).toHaveLength(0);
    expect(Math.max(...w)).toBe(100);
  });

  test("mean and sample stdev", () => {
    expect(mean([])).toBe(0);
    expect(mean([2, 4, 6])).toBe(4);
    expect(stdev([5])).toBe(0);
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 2);
  });

  test("median handles both parities", () => {
    expect(median([1, 2, 3])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe("committed vs discretionary", () => {
  test("an expense is committed when it came from a recurring rule", () => {
    expect(isCommitted(ex(1, 100, { isRecurring: true }))).toBe(true);
    expect(isCommitted(ex(1, 100, { recurringId: "r1" }))).toBe(true);
    expect(isCommitted(ex(1, 100))).toBe(false);
  });

  test("splitSpend separates the two populations", () => {
    const s = splitSpend([ex(1, 1000, { isRecurring: true }), ex(2, 400), ex(3, 600)], M, Y);
    expect(s.total).toBe(2000);
    expect(s.committed).toBe(1000);
    expect(s.discretionary).toBe(1000);
  });

  test("splitSpend can cut the month short", () => {
    const s = splitSpend([ex(1, 100), ex(20, 900)], M, Y, 7);
    expect(s.total).toBe(100);
  });

  test("deleted expenses are excluded", () => {
    const s = splitSpend([ex(1, 500), ex(2, 999, { deletedAt: Date.now() })], M, Y);
    expect(s.total).toBe(500);
  });

  test("getDiscretionaryByDay keeps zero days and drops recurring", () => {
    const series = getDiscretionaryByDay([ex(1, 300), ex(3, 100, { isRecurring: true }), ex(4, 200)], M, Y);
    expect(series).toHaveLength(31);
    expect(series[0]).toBe(300);
    expect(series[1]).toBe(0);
    expect(series[2]).toBe(0); // recurring, not discretionary
    expect(series[3]).toBe(200);
  });
});

describe("getCompletedDays", () => {
  test("today does not count — it is a partial day", () => {
    expect(getCompletedDays(M, Y, new Date(Y, M - 1, 8, 9))).toBe(7);
  });
  test("a finished month is complete, a future one is empty", () => {
    expect(getCompletedDays(11, Y, new Date(Y, M - 1, 8))).toBe(30);
    expect(getCompletedDays(1, 2027, new Date(Y, M - 1, 8))).toBe(0);
  });
  test("the first of the month has nothing finished", () => {
    expect(getCompletedDays(M, Y, new Date(Y, M - 1, 1, 23))).toBe(0);
  });
});

describe("day-of-week factors", () => {
  // The bug this replaces: the old version divided by the NUMBER OF
  // EXPENSES, so many small expenses on one weekday made it look cheap.
  test("measures spend per day, not average transaction size", () => {
    const expenses = [
      // Four Saturdays, ₹1000 each, split into four small expenses.
      ...[5, 12, 19, 26].flatMap((d) => [ex(d, 250), ex(d, 250), ex(d, 250), ex(d, 250)]),
      // Four Mondays, one ₹500 expense each.
      ...[7, 14, 21, 28].map((d) => ex(d, 500)),
    ];
    const f = getDayOfWeekFactors(expenses, new Date(Y, M - 1, 1), new Date(Y, M - 1, 28), 0);
    const SAT = 6;
    const MON = 1;
    // Saturdays really do cost twice what Mondays do.
    expect(f[SAT] / f[MON]).toBeCloseTo(2, 5);
  });

  test("days with no spend still count as observations", () => {
    // One ₹700 Tuesday in a 28-day window: the factor must be well under 7,
    // which is what you would get by averaging only the days you spent.
    const f = getDayOfWeekFactors([ex(1, 700)], new Date(Y, M - 1, 1), new Date(Y, M - 1, 28), 0);
    expect(f[2]).toBeGreaterThan(1);
    expect(f[2]).toBeLessThan(7.1);
  });

  test("factors are shrunk toward 1 when a weekday is barely observed", () => {
    const expenses = [ex(1, 2000), ex(8, 2000)]; // two Tuesdays only
    const raw = getDayOfWeekFactors(expenses, new Date(Y, M - 1, 1), new Date(Y, M - 1, 14), 0);
    const shrunk = getDayOfWeekFactors(expenses, new Date(Y, M - 1, 1), new Date(Y, M - 1, 14), 4);
    const TUE = 2;
    expect(raw[TUE]).toBeGreaterThan(shrunk[TUE]);
    expect(Math.abs(shrunk[TUE] - 1)).toBeLessThan(Math.abs(raw[TUE] - 1));
  });

  test("more observations of the same pattern means less shrinkage", () => {
    const two = getDayOfWeekFactors([ex(1, 1000), ex(8, 1000)], new Date(Y, M - 1, 1), new Date(Y, M - 1, 14));
    const four = getDayOfWeekFactors(
      [ex(1, 1000), ex(8, 1000), ex(15, 1000), ex(22, 1000)],
      new Date(Y, M - 1, 1),
      new Date(Y, M - 1, 28),
    );
    expect(four[2]).toBeGreaterThan(two[2]);
  });

  // Regression: the window used to reach 56 days back unconditionally, so
  // weeks the caller holds no data for were counted as "days you spent
  // nothing" — inventing evidence and flattening every factor.
  test("days with no data are not treated as days with no spend", () => {
    const oneWeek = [ex(1, 1000), ex(2, 1000), ex(3, 1000), ex(4, 1000), ex(5, 1000), ex(6, 1000), ex(7, 3000)];
    const clipped = getDayOfWeekFactors(oneWeek, new Date(Y, M - 1, 1), new Date(Y, M - 1, 7), 0);
    const MON = 1; // 7 Dec 2026
    expect(clipped[MON]).toBeCloseTo(3000 / (9000 / 7), 5);
  });

  test("no spend gives a flat shape", () => {
    expect(getDayOfWeekFactors([], new Date(Y, M - 1, 1), new Date(Y, M - 1, 28))).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  test("recurring spend does not shape the weekday curve", () => {
    const f = getDayOfWeekFactors(
      [ex(1, 50000, { isRecurring: true })],
      new Date(Y, M - 1, 1),
      new Date(Y, M - 1, 28),
    );
    expect(f).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
});

describe("rates", () => {
  test("each historical month is divided by its own length", () => {
    // Same daily rate, different month lengths → the rate is flat.
    const r = getHistoricalDailyRate([
      { month: 2, year: 2026, discretionary: 2800, days: 28 },
      { month: 3, year: 2026, discretionary: 3100, days: 31 },
    ]);
    expect(r).toBeCloseTo(100, 5);
  });

  test("recent months weigh more", () => {
    const r = getHistoricalDailyRate([
      { month: 1, year: 2026, discretionary: 3100, days: 31 },
      { month: 2, year: 2026, discretionary: 5600, days: 28 },
    ]);
    expect(r).toBeGreaterThan(100);
    expect(r).toBeLessThan(200);
  });

  test("blendRate shifts from history to this month as the month fills in", () => {
    const early = blendRate(400, 100, 1);
    const late = blendRate(400, 100, 28);
    expect(early).toBeLessThan(late);
    expect(early).toBeGreaterThan(100);
    expect(late).toBeGreaterThan(300);
  });

  test("blendRate falls back cleanly when one side is missing", () => {
    expect(blendRate(400, 0, 10)).toBe(400);
    expect(blendRate(400, 100, 0)).toBe(100);
  });
});

describe("forecastMonth", () => {
  const now = new Date(Y, M - 1, 8, 12); // 8 Dec 2026, midday

  test("a steady month projects to roughly the steady rate", () => {
    // ₹1,000 a day on days 1–7.
    const expenses = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 1000));
    const f = forecastMonth({ expenses, recurring: [], month: M, year: Y, now });
    expect(f.spent).toBe(7000);
    expect(f.completedDays).toBe(7);
    expect(f.remainingDays).toBe(23);
    expect(f.projected).toBeGreaterThan(29000);
    expect(f.projected).toBeLessThan(33000);
  });

  // The headline fix: the old model projected remaining days from history
  // alone, so a month running hot forecast as an ordinary one.
  test("a month running hot forecasts hot", () => {
    const history = [
      { month: 10, year: Y, discretionary: 3100, days: 31 },
      { month: 11, year: Y, discretionary: 3000, days: 30 },
    ]; // ₹100/day historically
    const hot = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 1000)); // ₹1,000/day now
    const f = forecastMonth({ expenses: hot, recurring: [], month: M, year: Y, now, history });
    const historyOnly = 7000 + 100 * 24;
    expect(f.projected).toBeGreaterThan(historyOnly * 2);
  });

  test("early in the month history carries the estimate", () => {
    const history = [
      { month: 10, year: Y, discretionary: 31000, days: 31 },
      { month: 11, year: Y, discretionary: 30000, days: 30 },
    ]; // ₹1,000/day
    const day2 = new Date(Y, M - 1, 2, 9);
    const f = forecastMonth({ expenses: [ex(1, 0)], recurring: [], month: M, year: Y, now: day2, history });
    expect(f.dailyRate).toBeGreaterThan(400);
    expect(f.usedHistory).toBe(true);
  });

  // The second fix: scheduled payments are known, not guessed at.
  test("recurring still due is added exactly, not averaged in", () => {
    const expenses = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 100));
    const recurring = [rec("r1", 15, 5000), rec("r2", 20, 2500)];
    const f = forecastMonth({ expenses, recurring, month: M, year: Y, now });
    expect(f.committedToCome).toBe(7500);
    expect(f.projected).toBeGreaterThan(7500);
  });

  test("a recurring payment already logged is not counted twice", () => {
    const expenses = [
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 100)),
      ex(10, 5000, { recurringId: "r1", isRecurring: true }),
    ];
    const atDay12 = new Date(Y, M - 1, 12, 9);
    const f = forecastMonth({ expenses, recurring: [rec("r1", 10, 5000)], month: M, year: Y, now: atDay12 });
    expect(f.committedToCome).toBe(0);
    expect(f.committedSpent).toBe(5000);
  });

  // The third fix: a one-off must not become a daily habit.
  test("a one-off purchase counts in the total but not in the rate", () => {
    const steady = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 500));
    const withLaptop = [...steady.slice(0, 6), ex(7, 500), ex(3, 50000)];
    const plain = forecastMonth({ expenses: steady, recurring: [], month: M, year: Y, now });
    const laptop = forecastMonth({ expenses: withLaptop, recurring: [], month: M, year: Y, now });

    expect(laptop.spent).toBe(plain.spent + 50000);
    // Without winsorising, the rate would jump by ~50000/7 ≈ 7,143 a day and
    // the projection by roughly 170,000. The daily rate must barely move.
    expect(laptop.dailyRate).toBeLessThan(plain.dailyRate * 2);
    expect(laptop.projected).toBeLessThan(plain.projected + 60000);
  });

  test("the interval brackets the projection and never dips below what is certain", () => {
    const expenses = [1, 2, 3, 4, 5, 6, 7].map((d, i) => ex(d, 200 + i * 300));
    const recurring = [rec("r1", 25, 4000)];
    const f = forecastMonth({ expenses, recurring, month: M, year: Y, now });
    expect(f.low).toBeLessThanOrEqual(f.projected);
    expect(f.high).toBeGreaterThanOrEqual(f.projected);
    expect(f.low).toBeGreaterThanOrEqual(f.spent + f.committedToCome);
  });

  // Regression: a band built from √D alone covers only day-to-day noise and
  // ignores that the RATE itself is a guess from a handful of days. On a
  // month running four times its historical rate, the first version's
  // interval excluded "this week was a blip" entirely.
  test("the interval covers a reversion to the historical rate", () => {
    const history = [
      { month: 9, year: Y, discretionary: 24000, days: 30 },
      { month: 10, year: Y, discretionary: 26350, days: 31 },
      { month: 11, year: Y, discretionary: 25500, days: 30 },
    ]; // ≈ ₹830/day
    const heavy = [ex(1, 2120), ex(2, 1240), ex(3, 6680), ex(4, 820), ex(5, 3458), ex(6, 2150), ex(7, 6563)];
    const f = forecastMonth({ expenses: heavy, recurring: [], month: M, year: Y, now, history });

    const ifItReverts = f.spent + f.committedToCome + 830 * 24;
    expect(f.low).toBeLessThan(ifItReverts);
    expect(f.high).toBeGreaterThan(f.projected);
  });

  test("the band widens as more of the month is left to guess at", () => {
    const series = [ex(1, 500), ex(2, 2500), ex(3, 400), ex(4, 3000), ex(5, 600)];
    const early = forecastMonth({
      expenses: series,
      recurring: [],
      month: M,
      year: Y,
      now: new Date(Y, M - 1, 6, 12),
    });
    const late = forecastMonth({
      expenses: [...series, ...Array.from({ length: 20 }, (_, i) => ex(i + 6, 1000))],
      recurring: [],
      month: M,
      year: Y,
      now: new Date(Y, M - 1, 26, 12),
    });
    expect(early.high - early.low).toBeGreaterThan(late.high - late.low);
  });

  test("a flat month has a narrow band, a spiky one a wide band", () => {
    const flat = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 1000));
    const spiky = [ex(1, 10), ex(2, 4000), ex(3, 20), ex(4, 3500), ex(5, 15), ex(6, 4200), ex(7, 5)];
    const a = forecastMonth({ expenses: flat, recurring: [], month: M, year: Y, now });
    const b = forecastMonth({ expenses: spiky, recurring: [], month: M, year: Y, now });
    expect(b.high - b.low).toBeGreaterThan(a.high - a.low);
  });

  test("the projection is continuous across midnight", () => {
    // The old model divided by a day count that included the partial day,
    // so the forecast lurched every morning. Late on the 7th and early on
    // the 8th should agree closely.
    const expenses = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 1000));
    const lateOn7 = forecastMonth({
      expenses: expenses.slice(0, 6),
      recurring: [],
      month: M,
      year: Y,
      now: new Date(Y, M - 1, 7, 23, 30),
    });
    const earlyOn8 = forecastMonth({
      expenses,
      recurring: [],
      month: M,
      year: Y,
      now: new Date(Y, M - 1, 8, 0, 30),
    });
    const drift = Math.abs(earlyOn8.projected - lateOn7.projected) / lateOn7.projected;
    expect(drift).toBeLessThan(0.1);
  });

  test("a finished month forecasts to exactly what was spent", () => {
    const expenses = [1, 2, 3].map((d) => ex(d, 1000, { month: 11 }));
    const f = forecastMonth({
      expenses,
      recurring: [],
      month: 11,
      year: Y,
      now: new Date(Y, M - 1, 8),
    });
    expect(f.remainingDays).toBe(0);
    expect(f.projected).toBe(3000);
    expect(f.low).toBe(3000);
    expect(f.high).toBe(3000);
  });

  test("an empty month does not produce NaN", () => {
    const f = forecastMonth({ expenses: [], recurring: [], month: M, year: Y, now });
    for (const v of [f.projected, f.low, f.high, f.dailyRate, f.discretionaryToCome]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(f.projected).toBe(0);
    expect(f.confidence).toBe("medium");
  });

  test("confidence grows with evidence", () => {
    const mk = (day: number, history: number) =>
      forecastMonth({
        expenses: Array.from({ length: Math.max(1, day - 1) }, (_, i) => ex(i + 1, 500)),
        recurring: [],
        month: M,
        year: Y,
        now: new Date(Y, M - 1, day, 12),
        history: Array.from({ length: history }, (_, i) => ({
          month: i + 1,
          year: Y,
          discretionary: 15000,
          days: 30,
        })),
      }).confidence;
    expect(mk(3, 0)).toBe("low");
    expect(mk(6, 0)).toBe("medium");
    expect(mk(21, 0)).toBe("high");
    expect(mk(12, 3)).toBe("high");
  });
});

describe("getMonthSpine", () => {
  test("headroom is what is left after payments already agreed to", () => {
    const s = getMonthSpine(60000, 36000, 10000, 23);
    expect(s.headroom).toBe(14000);
    expect(s.overBy).toBe(0);
    expect(s.freePerDay).toBeCloseTo(14000 / 23, 2);
  });

  test("committed spending can put you over on its own", () => {
    const s = getMonthSpine(40000, 36000, 10000, 10);
    expect(s.headroom).toBe(0);
    expect(s.overBy).toBe(6000);
    expect(s.freePerDay).toBeLessThan(0);
  });

  test("the last day divides by nothing", () => {
    expect(getMonthSpine(1000, 400, 0, 0).freePerDay).toBe(600);
  });
});

describe("getRateBuckets", () => {
  const now = new Date(Y, M - 1, 31, 23);

  test("a short final bucket is judged per day, not per week", () => {
    // ₹1,000 every day of December. Every bucket is on pace, including the
    // three-day one — which the old budget/5 comparison could never show.
    const expenses = Array.from({ length: 31 }, (_, i) => ex(i + 1, 1000));
    const buckets = getRateBuckets(expenses, M, Y, 1000, now);
    expect(buckets).toHaveLength(5);
    expect(buckets[4].fromDay).toBe(29);
    expect(buckets[4].toDay).toBe(31);
    expect(buckets[4].days).toBe(3);
    for (const b of buckets) {
      expect(b.perDay).toBeCloseTo(1000, 5);
      expect(b.vsShare).toBeCloseTo(1, 5);
      expect(b.over).toBe(false);
    }
  });

  test("an in-progress bucket divides by the days lived, not its full length", () => {
    const expenses = [ex(15, 2000), ex(16, 2000)];
    const buckets = getRateBuckets(expenses, M, Y, 1000, new Date(Y, M - 1, 16, 12));
    const current = buckets[2]; // days 15–21
    expect(current.days).toBe(2);
    expect(current.perDay).toBe(2000);
    expect(current.complete).toBe(false);
    expect(current.over).toBe(true);
  });

  test("buckets that have not started yet have no rate", () => {
    const buckets = getRateBuckets([], M, Y, 1000, new Date(Y, M - 1, 3, 9));
    expect(buckets[1].days).toBe(0);
    expect(buckets[1].perDay).toBe(0);
    expect(Number.isFinite(buckets[1].vsShare)).toBe(true);
  });

  test("a month with no budget yields no pace judgement", () => {
    const buckets = getRateBuckets([ex(1, 500)], M, Y, 0, now);
    expect(buckets.every((b) => !b.over)).toBe(true);
  });
});

describe("detectOutliers", () => {
  test("flags a spender that dwarfs its category", () => {
    const expenses = [ex(1, 100), ex(2, 110), ex(3, 105), ex(4, 95), ex(5, 4000)];
    const out = detectOutliers(expenses, M, Y);
    expect(out).toHaveLength(1);
    expect(out[0].expense.amount).toBe(4000);
  });

  // The old version skipped any category whose MAD was zero, so a run of
  // identical amounts hid the odd one out completely.
  test("still flags an outlier when every other amount is identical", () => {
    const expenses = [ex(1, 120), ex(2, 120), ex(3, 120), ex(4, 120), ex(5, 4000)];
    const out = detectOutliers(expenses, M, Y);
    expect(out.map((o) => o.expense.amount)).toEqual([4000]);
  });

  test("a category where everything is identical has no outlier", () => {
    const out = detectOutliers([ex(1, 120), ex(2, 120), ex(3, 120), ex(4, 120)], M, Y);
    expect(out).toEqual([]);
  });

  test("only the upper tail is interesting", () => {
    const expenses = [ex(1, 1000), ex(2, 1000), ex(3, 1000), ex(4, 1000), ex(5, 1)];
    expect(detectOutliers(expenses, M, Y)).toEqual([]);
  });

  test("small categories are left alone", () => {
    expect(detectOutliers([ex(1, 10), ex(2, 9000)], M, Y)).toEqual([]);
  });

  test("recurring payments are never outliers", () => {
    const expenses = [
      ex(1, 100),
      ex(2, 100),
      ex(3, 100),
      ex(4, 100),
      ex(5, 50000, { isRecurring: true, category: "eat-out" }),
    ];
    expect(detectOutliers(expenses, M, Y)).toEqual([]);
  });

  test("categories are judged separately", () => {
    const food = [1, 2, 3, 4].map((d) => ex(d, 200));
    const rent = [5, 6, 7, 8].map((d) => ex(d, 20000, { category: "miscellaneous" }));
    // A ₹20,000 rent payment is normal for rent and absurd for food.
    expect(detectOutliers([...food, ...rent], M, Y)).toEqual([]);
    const withBigMeal = [...food, ...rent, ex(9, 9000)];
    const out = detectOutliers(withBigMeal, M, Y);
    expect(out).toHaveLength(1);
    expect(out[0].expense.amount).toBe(9000);
  });
});

describe("getUnderShareStreak", () => {
  const now = new Date(Y, M - 1, 8, 12);

  test("counts finished days at or under the share", () => {
    const expenses = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 500));
    expect(getUnderShareStreak(expenses, 1000, now)).toBe(7);
  });

  test("today is not counted — it is not finished", () => {
    const expenses = [...[1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 500)), ex(8, 99999)];
    expect(getUnderShareStreak(expenses, 1000, now)).toBe(7);
  });

  test("an over-share day ends the streak", () => {
    const expenses = [ex(1, 500), ex(2, 500), ex(3, 9000), ex(4, 500), ex(5, 500), ex(6, 500), ex(7, 500)];
    expect(getUnderShareStreak(expenses, 1000, now)).toBe(4); // days 7,6,5,4
  });

  test("a day with nothing logged counts as under", () => {
    expect(getUnderShareStreak([ex(1, 100)], 1000, now)).toBe(7);
  });

  test("the walk stops where the data starts, rather than inventing quiet days", () => {
    const expenses = [ex(6, 100), ex(7, 100)];
    expect(getUnderShareStreak(expenses, 1000, now)).toBe(2);
  });

  test("no share and no data give no streak", () => {
    expect(getUnderShareStreak([ex(1, 10)], 0, now)).toBe(0);
    expect(getUnderShareStreak([], 1000, now)).toBe(0);
  });
});

describe("getCategoryLedger", () => {
  test("ranks by spend and reports each share", () => {
    const rows = getCategoryLedger(
      [ex(1, 600), ex(2, 300, { category: "transport" }), ex(3, 100, { category: "groceries" })],
      M,
      Y,
    );
    expect(rows.map((r) => r.category)).toEqual(["eat-out", "transport", "groceries"]);
    expect(rows[0].share).toBeCloseTo(0.6, 5);
  });

  test("calls out how much of a category is committed", () => {
    const rows = getCategoryLedger([ex(1, 5000, { isRecurring: true }), ex(2, 1000)], M, Y);
    expect(rows[0].committed).toBe(5000);
    expect(rows[0].total).toBe(6000);
  });

  test("compares against a category budget when there is one", () => {
    const rows = getCategoryLedger([ex(1, 1200)], M, Y, { "eat-out": 1000 });
    expect(rows[0].overBudget).toBe(true);
    expect(rows[0].budgetUsed).toBeCloseTo(1.2, 5);
  });

  test("a category without a budget is not judged", () => {
    const rows = getCategoryLedger([ex(1, 1200)], M, Y, {});
    expect(rows[0].budget).toBeNull();
    expect(rows[0].overBudget).toBe(false);
    expect(rows[0].budgetUsed).toBeNull();
  });
});

describe("getMonthDelta", () => {
  const previous = [1, 2, 3, 4, 5, 6, 7].map((d) => ex(d, 1000, { month: 11 }));

  test("comparing a part-month to a whole one is misleading, so cut both", () => {
    const whole = [...previous, ...Array.from({ length: 23 }, (_, i) => ex(i + 8, 1000, { month: 11 }))];
    const unfair = getMonthDelta(7000, whole, 11, Y);
    const fair = getMonthDelta(7000, whole, 11, Y, 7);
    expect(unfair.change).toBeLessThan(0);
    expect(fair.change).toBe(0);
    expect(fair.samePeriod).toBe(true);
  });

  test("percentage change is null when there is nothing to compare against", () => {
    expect(getMonthDelta(5000, [], 11, Y).changePct).toBeNull();
  });

  test("reports a rise as a positive change", () => {
    const d = getMonthDelta(14000, previous, 11, Y, 7);
    expect(d.change).toBe(7000);
    expect(d.changePct).toBeCloseTo(100, 5);
  });
});
