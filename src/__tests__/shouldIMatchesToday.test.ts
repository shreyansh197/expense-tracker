/// <reference types="jest" />
/**
 * "Should I?" says what Today says. From a real report: Today showed ₹1,491
 * left (₹1,935 for the day less ₹444 logged), while "Should I?" showed
 * "₹1,903 a day now" — today's spend spread over the month.
 */
import { todayFigures } from "@/lib/todayNumber";
import { canAfford } from "@/lib/affordability";
import { verdictWords } from "@/lib/wishlist";
import type { MonthForecast, MonthSpine } from "@/lib/monthModel";

const free = 26646; // after the ₹444: (26,646 + 444) / 14 = 1,935
const days = 14;
const spine = { budget: 30000, spent: 3354, committedToCome: 0, headroom: free, freePerDay: free / days, overBy: 0, spendDays: days } as unknown as MonthSpine;
const forecast = { dailyRate: 300, remainingDays: 13, projected: 7000, spendDays: days } as unknown as MonthForecast;
const ask = (amount: number) =>
  canAfford({ amount, spine, forecast, month: 12, year: 2026, today: { left: todayFigures(free, 444, days).left, free, daysCounted: days } });
const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

test("Today's figures: ₹1,935 for the day, ₹1,491 left, ₹2,049 tomorrow if you stop", () => {
  expect(todayFigures(free, 444, days)).toEqual({ allowance: 1935, left: 1491, tomorrow: 2049 });
});

test("₹455 is go ahead, and the sheet shows Today's numbers after it", () => {
  const a = ask(455);
  expect(a.verdict).toBe("comfortable");
  const w = verdictWords("go", a, money, 13);
  expect(w.rows).toEqual([
    ["Left today after this", "₹1,036"],
    ["From tomorrow", "₹2,014 a day"],
  ]);
});

test("more than what is left today is never go ahead, however much the month holds", () => {
  const a = ask(1600);
  expect(a.verdict).toBe("tight");
  expect(verdictWords("wait", a, money, 13).sentence).toBe("It's ₹109 more than today's ₹1,491.");
});
