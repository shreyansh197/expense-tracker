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

import { findOnWishlist } from "@/lib/wishlist";

describe("keeping something from Should I?", () => {
  const items: WishItem[] = [wish("a", "Running shoes", 2500), wish("b", "Headphones", 4999)];
  test("a typed name finds it, whatever the case or spacing", () => {
    expect(findOnWishlist(items, "  running   SHOES ", 3000)).toEqual({ item: items[0], sure: true });
  });
  test("with no shared word, a price within a fifth is only a guess to confirm", () => {
    expect(findOnWishlist(items, "", 2600)).toEqual({ item: items[0], sure: false });
    expect(findOnWishlist(items, "", 3200)).toBeNull();
  });
  test("a word in the note is enough — no exact name needed", () => {
    expect(findOnWishlist(items, "new running gear", 1800)).toEqual({ item: items[0], sure: true });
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

describe("WishBoughtPrompt contract", () => {
  const src = readSource("components/wishlist/WishBoughtPrompt.tsx");
  test("meets the baseline accessibility contract", () => expectBaselineContract(src));
  test("exports the WishBoughtPrompt component", () => expect(src).toMatch(/export\s+function\s+WishBoughtPrompt\b/));
  test("asks, never assumes, after any new spend", () => {
    expect(src).toContain("Was this the");
    expect(src).toContain("Yes, I got it");
    expect(readSource("components/home/MorphExpenseForm.tsx")).toContain("new CustomEvent<SpendLogged>(SPEND_EVENT");
    expect(readSource("components/layout/AppShell.tsx")).toContain("<WishBoughtPrompt />");
  });
});

describe("WishLine contract", () => {
  const src = readSource("components/home/WishLine.tsx");
  test("meets the baseline accessibility contract", () => expectBaselineContract(src));
  test("exports the WishLine component", () => expect(src).toMatch(/export\s+function\s+WishLine\b/));
  test("sits under Today's number and opens the list", () => {
    expect(src).toContain('href="/wishlist"');
    expect(readSource("components/home/HomeScreen.tsx")).toContain("<WishLine formatCurrency={formatCurrency} room={ledger.room} />");
  });
});

describe("the wishlist screen", () => {
  const src = readSource("components/wishlist/WishlistScreen.tsx");
  test("its panel opens on a tap and can always be put away", () => {
    expect(src).toContain("onClick={() => setPickedId(on ? null : p.item.id)}");
    expect(src).toContain('aria-label="Close"');
    expect(src).toContain('e.key === "Escape" && setPickedId(null)');
  });
  test("make room is kept out of the daily figure, not the budget", () => {
    expect(readSource("components/home/useHomeLedger.ts")).toContain("const room = roomFor(settings.wishlist, month, year);");
    expect(readSource("hooks/useMonthContext.ts")).toContain("reserve: roomFor(settings.wishlist, month, year)");
  });
  test("on an iPad the dock stands beside it, and its plus works", () => {
    expect(readSource("components/home/HomeDock.tsx")).toContain('const SPLIT_ROUTES: readonly string[] = ["/wishlist", "/year"];');
    expect(readSource("components/you/SubScreen.tsx")).toContain("{split && <SplitQuickAdd />}");
  });
});
