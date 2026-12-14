/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";
import { buildMonthPicture, composeWeekly, judgeWishes, pickWishAlert, wishContext, wishTag, withoutAmounts } from "@/lib/notificationDigest";
import { wishCategory, wishMonthKey, wishToShow } from "@/lib/wishlist";
import type { Expense, WishItem } from "@/types";

let n = 0;
const exp = (day: number, amount: number, month = 12, year = 2026): Expense => ({
  id: `e${++n}`, category: "food", amount, day, month, year, createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "t",
});
const steady = (perDay: number, through: number, month = 12, year = 2026) =>
  Array.from({ length: through }, (_, i) => exp(i + 1, perDay, month, year));
const wish = (id: string, name: string, amount: number, addedAt = new Date(2026, 8, 3).getTime()): WishItem => ({ id, name, amount, addedAt });

const NOW = new Date(2026, 11, 15, 10);
const history = [...steady(900, 30, 9), ...steady(900, 31, 10), ...steady(900, 30, 11)];
const expenses = [...history, ...steady(900, 14)];
const p = buildMonthPicture({ expenses, recurring: [], budget: 40000, month: 12, year: 2026, now: NOW });
const ctx = wishContext(p, expenses, () => 40000);
const list = [wish("w1", "Headphones", 2000), wish("w2", "A trip to Goa", 90000)];

describe("the wishlist closes its loop", () => {
  test("a wish that fits is shown once a month, then waits for the next", () => {
    const v = judgeWishes(list, ctx);
    expect(v[0].item.id).toBe("w1");
    expect(v[0].fold).toBe("go");
    expect(wishToShow(v, new Set(), 12, 2026)?.item.id).toBe("w1");
    expect(wishToShow(v, new Set([wishMonthKey("w1", 12, 2026)]), 12, 2026)).toBeNull();
    expect(wishToShow(v, new Set([wishMonthKey("w1", 11, 2026)]), 12, 2026)?.item.id).toBe("w1");
  });

  test("bought, it is logged in its own category or Shopping", () => {
    expect(wishCategory({ ...list[0], category: "tech" }, ["tech", "shopping"])).toBe("tech");
    expect(wishCategory({ ...list[0], category: "gone" }, ["shopping"])).toBe("shopping");
  });

  test("a 10 am note says it fits, what it leaves, and how long it waited — once a month", () => {
    const v = judgeWishes(list, ctx);
    const a = pickWishAlert(v, p, "INR", new Set(), NOW)!;
    expect(a.title).toBe("Yours today: Headphones");
    expect(a.body).toMatch(/^₹2,000 still leaves you ₹[\d,]+ a day\. On your wishlist since September\.$/);
    expect(a.url).toBe("/wishlist");
    expect(a.tag).toBe(wishTag("w1", 12, 2026));
    expect(pickWishAlert(v, p, "INR", new Set([a.tag]), NOW)).toBeNull();
    expect(withoutAmounts(a).body).not.toMatch(/₹/);
  });

  test("the weekly digest names what is next on the list", () => {
    const v = judgeWishes([wish("w2", "A trip to Goa", 90000)], ctx);
    const m = composeWeekly(p, expenses, new Date(2026, 11, 13, 21), "INR", v);
    const v2 = v[0];
    if (v2.answer.affordableFrom) expect(m.body).toMatch(/ Next on your wishlist: A trip to Goa, from \w+( \d{4})?\.$/);
    else expect(m.body).not.toContain("wishlist");
  });
});

describe("WishSlip contract", () => {
  const src = readSource("components/home/WishSlip.tsx");
  test("meets the baseline accessibility contract", () => expectBaselineContract(src));
  test("exports the WishSlip component", () => expect(src).toMatch(/export\s+function\s+WishSlip\b/));
  test("names itself, and offers buying it or not yet", () => {
    expect(src).toContain('aria-label="From your wishlist"');
    expect(src).toContain("I bought it");
    expect(src).toContain("Not yet");
  });
  test("Today shows it only when no other slip is up", () => {
    expect(readSource("components/home/HomeScreen.tsx")).toContain("!slip && <WishSlip");
  });
  test("there is a switch for it, and the server sends it", () => {
    expect(readSource("components/you/NotificationsScreen.tsx")).toContain('key: "wishAlerts"');
    const route = readSource("app/api/push/send/route.ts");
    expect(route).toContain('wish: prefs.wishAlerts !== false && t === "10:00"');
    expect(route).toContain("pickWishAlert(");
    expect(route).toContain("recurring_expenses, wishlist");
  });
});

import { monthlyShare, planChoices, planPayment, planState, savedFor, tendPlan } from "@/lib/wishlist";
import { composeBills } from "@/lib/notificationDigest";

describe("saving up for a wish", () => {
  const item: WishItem = { ...wish("h", "Headphones", 4999), plan: { recurringId: "r1", perMonth: 1670, months: 3, startedAt: 0 } };
  const share = (amount: number, month: number): Expense => ({ ...exp(14, amount, month), recurringId: "r1", isRecurring: true });

  test("each month's share is a round ten, never more than what is left", () => {
    expect(monthlyShare(4999, 3)).toBe(1670);
    expect(monthlyShare(4999, 1)).toBe(4999);
    expect(monthlyShare(25, 6)).toBe(10);
    expect(monthlyShare(0, 3)).toBe(0);
  });

  test("the choices say when it is paid for", () => {
    const c = planChoices(4999, new Date(2026, 11, 14));
    expect(c.find((x) => x.months === 3)).toEqual({ months: 3, perMonth: 1670, by: { month: 2, year: 2027 } });
    expect(c[0]).toEqual({ months: 1, perMonth: 4999, by: { month: 12, year: 2026 } });
  });

  test("the share is an ordinary repeating payment, named for the wish", () => {
    const p = planPayment(item, 1670, "r1", ["shopping"], new Date(2026, 11, 30));
    expect(p).toMatchObject({ id: "r1", amount: 1670, day: 28, remark: "Put by · Headphones", frequency: "monthly", active: true, category: "shopping" });
  });

  test("what is put by is the sum of its shares; the last share is only what is left; then it stops", () => {
    const pay = planPayment(item, 1670, "r1", ["shopping"]);
    const two = [share(1670, 12), share(1670, 1)];
    expect(savedFor(item, two)).toBe(3340);
    expect(planState(item, 3340, pay)).toMatchObject({ rest: 1659, paid: false, sharesLeft: 1 });
    expect(tendPlan(item, 3340, pay)).toEqual({ amount: 1659 });
    expect(tendPlan(item, 4999, { ...pay, amount: 1659 })).toEqual({ active: false });
    expect(planState(item, 4999, { ...pay, active: false })).toMatchObject({ paid: true, paused: false });
    expect(planState(item, 1670, { ...pay, active: false })).toMatchObject({ paused: true });
  });

  test("a wish being saved for isn't offered as 'fits' — it says 'paid for' when it is", () => {
    const v = judgeWishes([{ ...item, amount: 1500 }], ctx);
    expect(wishToShow(v, new Set(), 12, 2026)).toBeNull();
    const a = pickWishAlert(v, p, "INR", new Set(), NOW, [share(1500, 12)])!;
    expect(a.title).toBe("Paid for: Headphones");
    expect(a.body).toBe("All ₹1,500 is put by. It's yours — go and get it.");
  });

  test("tomorrow's share reads as a share, not a bill", () => {
    const pay = planPayment(item, 1670, "r1", ["shopping"], new Date(2026, 11, 16));
    const out = composeBills([pay], [], new Date(2026, 11, 15, 9), "INR");
    expect(out[0].title).toBe("Tomorrow ₹1,670 goes by for Headphones");
  });
});

describe("PutBy contract", () => {
  const src = readSource("components/wishlist/PutBy.tsx");
  test("meets the baseline accessibility contract", () => expectBaselineContract(src));
  test("exports SaveUp and PlanTicket", () => {
    expect(src).toMatch(/export\s+function\s+SaveUp\b/);
    expect(src).toMatch(/export\s+function\s+PlanTicket\b/);
  });
  test("choices are a radio group, progress is a progressbar", () => {
    expect(src).toContain('role="radiogroup"');
    expect(src).toContain('role="progressbar"');
    expect(src).toContain("Start putting it by");
    expect(src).toContain("Give it back");
  });
});

import { findOnWishlist } from "@/lib/wishlist";

describe("keeping something from Should I?", () => {
  const items: WishItem[] = [wish("a", "Running shoes", 2500), wish("b", "Headphones", 4999)];
  test("a typed name finds it, whatever the case or spacing", () => {
    expect(findOnWishlist(items, "  running   SHOES ", 3000)).toEqual({ item: items[0], sure: true });
  });
  test("with no name, the same price is only a guess to confirm", () => {
    expect(findOnWishlist(items, "", 2500)).toEqual({ item: items[0], sure: false });
    expect(findOnWishlist(items, "", 2501)).toBeNull();
  });
  test("a new name is something new", () => {
    expect(findOnWishlist(items, "Jacket", 1200)).toBeNull();
  });
  test("it never names a wish after its category", () => {
    const src = readSource("components/afford/AffordSheet.tsx");
    expect(src).not.toContain("draft.remark.trim() || draft.label, draft.amount");
    expect(src).toContain('label="What is it?"');
    expect(src).toContain("No, something else");
  });
});
