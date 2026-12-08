/// <reference types="jest" />
import type { Expense } from "@/types";
import { buildTips, type TipInput } from "@/lib/monthTips";
import { forecastMonth, getMonthSpine, getCategoryLedger, getMonthDelta } from "@/lib/monthModel";
import { getEvenDailyShare } from "@/lib/dayLedger";

const M = 12;
const Y = 2026;
const DAYS = 31;
const BUDGET = 60000;
const now = new Date(Y, M - 1, 11, 12); // 10 completed days

let seq = 0;
function ex(day: number, amount: number, o: Partial<Expense> = {}): Expense {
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
    ...o,
  };
}

const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const categoryName = (id: string) => ({ "eat-out": "Eat Out", transport: "Transport", miscellaneous: "Misc" })[id] ?? id;

function makeInput(expenses: Expense[], over: Partial<TipInput> = {}): TipInput {
  const dailyShare = getEvenDailyShare(BUDGET, DAYS);
  const forecast = forecastMonth({ expenses, recurring: over.forecast ? [] : [], month: M, year: Y, now });
  const spine = getMonthSpine(BUDGET, forecast.spent, forecast.committedToCome, forecast.remainingDays);
  return {
    expenses,
    categories: getCategoryLedger(expenses, M, Y),
    forecast,
    spine,
    delta: getMonthDelta(forecast.spent, [], 11, Y, 11),
    weekdayFactors: [1, 1, 1, 1, 1, 1, 1],
    streak: 0,
    budget: BUDGET,
    dailyShare,
    month: M,
    year: Y,
    daysInMonth: DAYS,
    today: 11,
    money,
    categoryName,
    ...over,
  };
}

const ids = (t: ReturnType<typeof buildTips>) => t.map((x) => x.id);

describe("buildTips", () => {
  test("says nothing when there is nothing to say", () => {
    const tips = buildTips(makeInput([]));
    // An empty month has no habits, no overspend and nothing to compare.
    expect(tips.filter((t) => ["over", "oneoff", "weekday", "compare"].includes(t.id))).toEqual([]);
  });

  test("leads with being over budget", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 7000));
    const tips = buildTips(makeInput(expenses));
    expect(tips[0].id).toBe("over");
    expect(tips[0].headline).toContain("past your budget");
  });

  test("every tip is one sentence of plain language", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 900));
    for (const tip of buildTips(makeInput(expenses))) {
      expect(tip.headline.length).toBeLessThan(90);
      expect(tip.headline.trim().endsWith(".")).toBe(true);
      expect(tip.headline).not.toMatch(/undefined|NaN|Infinity/);
      if (tip.detail) expect(tip.detail).not.toMatch(/undefined|NaN|Infinity/);
    }
  });

  test("at most `limit` tips come back, most pressing first", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 5000));
    const tips = buildTips(makeInput(expenses), 3);
    expect(tips.length).toBeLessThanOrEqual(3);
    const weights = tips.map((t) => t.weight);
    expect([...weights].sort((a, b) => b - a)).toEqual(weights);
  });
});

describe("the one-off tip", () => {
  // The single most useful thing to tell someone having a bad month:
  // whether it is a habit or two unusual payments.
  test("fires when two payments carry the month and the rest is calm", () => {
    const expenses = [
      ...Array.from({ length: 8 }, (_, i) => ex(i + 1, 300)),
      ex(3, 14000, { remark: "Kajal didi", category: "miscellaneous" }),
      ex(6, 9000, { remark: "Birthday gift", category: "miscellaneous" }),
    ];
    const tips = buildTips(makeInput(expenses));
    const tip = tips.find((t) => t.id === "oneoff");
    expect(tip).toBeDefined();
    expect(tip!.headline).toContain("₹23,000");
    expect(tip!.detail).toContain("Kajal didi");
    expect(tip!.detail).toContain("Birthday gift");
  });

  test("does not fire when the spending is simply steady and high", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 5000));
    expect(ids(buildTips(makeInput(expenses)))).not.toContain("oneoff");
  });

  test("does not fire when taking the big two out still leaves you over", () => {
    const expenses = [
      ...Array.from({ length: 8 }, (_, i) => ex(i + 1, 4000)),
      ex(3, 14000, { remark: "A" }),
      ex(6, 9000, { remark: "B" }),
    ];
    expect(ids(buildTips(makeInput(expenses)))).not.toContain("oneoff");
  });

  test("needs enough entries to judge", () => {
    const expenses = [ex(1, 14000, { remark: "A" }), ex(2, 300)];
    expect(ids(buildTips(makeInput(expenses)))).not.toContain("oneoff");
  });
});

describe("the weekday tip", () => {
  const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 900));

  test("names the costly weekday and counts how many are left", () => {
    const factors = [1, 1, 1, 1, 1, 1, 2.4]; // Saturdays
    const tip = buildTips(makeInput(expenses, { weekdayFactors: factors })).find((t) => t.id === "weekday");
    expect(tip).toBeDefined();
    expect(tip!.headline).toContain("Saturdays");
    expect(tip!.headline).toContain("2.4×");
    // December 2026 has Saturdays on the 12th, 19th and 26th after the 11th.
    expect(tip!.detail).toContain("3 left");
  });

  test("stays quiet when no day stands out", () => {
    const factors = [1, 1.1, 0.9, 1, 1.05, 1.2, 1.1];
    expect(ids(buildTips(makeInput(expenses, { weekdayFactors: factors })))).not.toContain("weekday");
  });

  test("carries a seven-bar mark with the costly day highlighted", () => {
    const factors = [1, 1, 1, 1, 1, 1, 2.4];
    const tip = buildTips(makeInput(expenses, { weekdayFactors: factors })).find((t) => t.id === "weekday");
    expect(tip!.mark).toEqual({ type: "bars", values: factors, highlight: 6, labels: ["S", "M", "T", "W", "T", "F", "S"] });
  });
});

describe("the good-news tips", () => {
  test("on-track says how far under you will finish", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 400));
    const tip = buildTips(makeInput(expenses)).find((t) => t.id === "ontrack");
    expect(tip).toBeDefined();
    expect(tip!.good).toBe(true);
    expect(tip!.headline).toContain("under");
  });

  test("a streak is reported, but never ahead of a problem", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 7000));
    const tips = buildTips(makeInput(expenses, { streak: 6 }), 9);
    const streak = tips.findIndex((t) => t.id === "streak");
    const over = tips.findIndex((t) => t.id === "over");
    expect(streak).toBeGreaterThan(over);
  });

  test("spending less than last month reads as good news", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 400));
    const previous = Array.from({ length: 11 }, (_, i) => ex(i + 1, 2000, { month: 11 }));
    const tip = buildTips(
      makeInput(expenses, { delta: getMonthDelta(4000, previous, 11, Y, 11) }),
    ).find((t) => t.id === "compare");
    expect(tip).toBeDefined();
    expect(tip!.good).toBe(true);
    expect(tip!.headline).toContain("behind last month");
  });

  test("an unfair comparison is never made", () => {
    const previous = Array.from({ length: 30 }, (_, i) => ex(i + 1, 2000, { month: 11 }));
    // No throughDay: a part month against a whole one.
    const tip = buildTips(
      makeInput([ex(1, 400)], { delta: getMonthDelta(400, previous, 11, Y) }),
    ).find((t) => t.id === "compare");
    expect(tip).toBeUndefined();
  });
});

describe("the actionable tips", () => {
  test("pace gives the number to hold to and the cost of not", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 3000));
    const tip = buildTips(makeInput(expenses)).find((t) => t.id === "pace");
    expect(tip).toBeDefined();
    expect(tip!.headline).toMatch(/Hold to ₹[\d,]+ a day/);
    expect(tip!.detail).toMatch(/finish about ₹[\d,]+ over/);
  });

  test("pace stays quiet once you are already over", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 7000));
    expect(ids(buildTips(makeInput(expenses)))).not.toContain("pace");
  });

  test("the category tip is sized from what that category really costs", () => {
    const expenses = [
      ...Array.from({ length: 6 }, (_, i) => ex(i + 1, 800, { category: "eat-out" })),
      ...Array.from({ length: 4 }, (_, i) => ex(i + 1, 200, { category: "transport" })),
    ];
    const tip = buildTips(makeInput(expenses)).find((t) => t.id === "category");
    expect(tip).toBeDefined();
    expect(tip!.headline).toContain("Eat Out");
    // ₹800 typical × the 2 whole weeks left after the 11th of a 31-day month.
    expect(tip!.headline).toContain("₹1,600");
    expect(tip!.detail).toContain("2 weeks left");
  });

  test("no category tip when the month is nearly over", () => {
    const expenses = Array.from({ length: 6 }, (_, i) => ex(i + 1, 800));
    const late = buildTips(makeInput(expenses, { today: 29, forecast: { ...makeInput(expenses).forecast, remainingDays: 2 } }));
    expect(ids(late)).not.toContain("category");
  });
});

describe("the committed tip", () => {
  test("warns when most of what is left is already promised", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 1000));
    const base = makeInput(expenses);
    const forecast = { ...base.forecast, committedToCome: 30000 };
    const spine = getMonthSpine(BUDGET, forecast.spent, forecast.committedToCome, forecast.remainingDays);
    const tip = buildTips(makeInput(expenses, { forecast, spine })).find((t) => t.id === "committed");
    expect(tip).toBeDefined();
    expect(tip!.headline).toContain("already promised");
    expect(tip!.mark).toEqual({ type: "split", share: expect.any(Number) });
  });

  test("stays quiet when the recurring load is small", () => {
    const expenses = Array.from({ length: 10 }, (_, i) => ex(i + 1, 1000));
    const base = makeInput(expenses);
    const forecast = { ...base.forecast, committedToCome: 500 };
    expect(ids(buildTips(makeInput(expenses, { forecast })))).not.toContain("committed");
  });
});

