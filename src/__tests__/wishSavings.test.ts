/// <reference types="jest" />
import {
  WAIT_DAYS,
  askChips,
  byChoices,
  cleanWish,
  matchPurchase,
  monthBefore,
  monthlyAsk,
  perMonthFor,
  whenWords,
  wishState,
} from "@/lib/wishSavings";
import type { WishItem } from "@/types";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 14, 12);
const wish = (id: string, name: string, amount: number, extra: Partial<WishItem> = {}): WishItem => ({
  id,
  name,
  amount,
  addedAt: NOW.getTime() - 30 * DAY,
  ...extra,
});

describe("a wish's state", () => {
  test("new and nothing put by: it waits a week", () => {
    const w = wish("a", "Camera", 45000, { addedAt: NOW.getTime() - 2 * DAY });
    expect(wishState(w, NOW.getTime())).toEqual({ kind: "waiting", daysLeft: WAIT_DAYS - 2 });
  });
  test("putting money by ends the wait early", () => {
    const w = wish("a", "Camera", 45000, { addedAt: NOW.getTime() - DAY, saved: 1000 });
    expect(wishState(w, NOW.getTime())).toEqual({ kind: "saving", saved: 1000, rest: 44000 });
  });
  test("after the week it is saving, even with nothing put by", () => {
    expect(wishState(wish("a", "Camera", 45000), NOW.getTime()).kind).toBe("saving");
  });
  test("all of it put by: ready", () => {
    expect(wishState(wish("a", "Camera", 45000, { saved: 45000 }), NOW.getTime())).toEqual({ kind: "ready" });
  });
});

describe("by when", () => {
  test("from December, by March is three goes, rounded up to ₹100", () => {
    const w = wish("a", "Goa", 26000, { by: { month: 3, year: 2027 }, saved: 1000 });
    expect(perMonthFor(w, NOW)).toEqual({ amount: 8400, months: 3 });
  });
  test("a month already here or past asks for the rest at once", () => {
    const w = wish("a", "Goa", 26000, { by: { month: 12, year: 2026 } });
    expect(perMonthFor(w, NOW)).toEqual({ amount: 26000, months: 1 });
  });
  test("no date, or nothing left to put by: nothing to say", () => {
    expect(perMonthFor(wish("a", "Goa", 26000), NOW)).toBeNull();
    expect(perMonthFor(wish("a", "Goa", 26000, { by: { month: 3, year: 2027 }, saved: 26000 }), NOW)).toBeNull();
  });
  test("the months offered start next month and run a year", () => {
    const c = byChoices(NOW);
    expect(c[0]).toEqual({ month: 1, year: 2027 });
    expect(c).toHaveLength(12);
    expect(c[11]).toEqual({ month: 12, year: 2027 });
  });
});

describe("the monthly question", () => {
  const list = [wish("cam", "Camera", 45000, { saved: 40000 }), wish("goa", "Goa", 26000)];
  test("asks about the first thing that still needs money — and proposes no amount", () => {
    expect(monthlyAsk(list, 16374)).toEqual({ item: list[0] });
  });
  test("the amounts to tap are small and round, never more than the month left or the thing needs", () => {
    expect(askChips(16374, 26000)).toEqual([500, 1000, 2000, 5000]);
    expect(askChips(16374, 1500)).toEqual([500, 1000]);
    expect(askChips(800, 26000)).toEqual([500]);
  });
  test("skips what is ready or bought", () => {
    const l = [wish("a", "A", 100, { saved: 100 }), wish("b", "B", 500, { boughtAt: 1 }), wish("c", "C", 900)];
    expect(monthlyAsk(l, 2000)?.item.id).toBe("c");
  });
  test("a month that left under ₹100, or nothing, asks nothing", () => {
    expect(monthlyAsk(list, 99)).toBeNull();
    expect(monthlyAsk(list, 0)).toBeNull();
    expect(monthlyAsk([], 5000)).toBeNull();
  });
  test("the month before January is last December", () => {
    expect(monthBefore({ month: 1, year: 2027 })).toEqual({ month: 12, year: 2026 });
    expect(monthBefore({ month: 7, year: 2027 })).toEqual({ month: 6, year: 2027 });
  });
});

describe("telling a bought thing apart", () => {
  const list = [wish("cam", "Camera", 45000), wish("hp", "Headphones", 2500)];
  test("a shared word in the note is enough", () => {
    expect(matchPurchase(list, { remark: "sony a7 CAMERA" })?.id).toBe("cam");
  });
  test("the price alone never matches", () => {
    expect(matchPurchase(list, { remark: "" })).toBeNull();
    expect(matchPurchase(list, { remark: "rent" })).toBeNull();
  });
  test("recurring payments are never a wish", () => {
    expect(matchPurchase(list, { remark: "camera", isRecurring: true })).toBeNull();
  });
});

test("old fields from earlier builds are dropped before a write", () => {
  const old = { ...wish("a", "Camera", 45000, { saved: 10 }), room: { perMonth: 5 }, plan: {} } as unknown as WishItem;
  expect(cleanWish(old)).toEqual({ id: "a", name: "Camera", amount: 45000, addedAt: old.addedAt, saved: 10 });
});

test("months read as words", () => {
  expect(whenWords({ month: 3, year: 2027 }, NOW)).toBe("March");
  expect(whenWords({ month: 3, year: 2028 }, NOW)).toBe("March 2028");
});

describe("applyBought", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { applyBought, budgetKeyOf } = require("@/lib/wishSavings") as typeof import("@/lib/wishSavings");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { monthKeyOf } = require("@/lib/notificationDigest") as typeof import("@/lib/notificationDigest");
  const when = { month: 12, year: 2026 };
  const list = [wish("a", "Camera", 10000, { saved: 4000 }), wish("b", "Desk", 5000)];

  test("budget key matches notificationDigest's monthKeyOf", () => {
    expect(budgetKeyOf(when)).toBe(monthKeyOf(12, 2026));
    expect(budgetKeyOf({ month: 3, year: 2027 })).toBe(monthKeyOf(3, 2027));
  });

  test("raises the month's budget by what was put by, once", () => {
    const r = applyBought(list, { "2026-12": 50000 }, 40000, "a", when, undefined, 111);
    expect(r?.fromSavings).toBe(4000);
    expect(r?.monthlyBudgets?.["2026-12"]).toBe(54000);
    expect(r?.wishlist.find((i) => i.id === "a")?.boughtAt).toBe(111);
    // A second tap on the result does nothing.
    expect(applyBought(r!.wishlist, r!.monthlyBudgets, 40000, "a", when, undefined, 222)).toBeNull();
  });

  test("falls back to salary when the month has no override", () => {
    const r = applyBought(list, undefined, 40000, "a", when, undefined, 1);
    expect(r?.monthlyBudgets?.["2026-12"]).toBe(44000);
  });

  test("savings never cover more than was paid", () => {
    const r = applyBought(list, undefined, 40000, "a", when, 1500, 1);
    expect(r?.fromSavings).toBe(1500);
    expect(r?.monthlyBudgets?.["2026-12"]).toBe(41500);
  });

  test("nothing put by leaves the budget alone", () => {
    const r = applyBought(list, { "2026-12": 50000 }, 40000, "b", when, undefined, 1);
    expect(r?.fromSavings).toBe(0);
    expect(r?.monthlyBudgets).toBeUndefined();
  });

  test("unknown id returns null", () => {
    expect(applyBought(list, undefined, 0, "zzz", when, undefined, 1)).toBeNull();
  });
});
