/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";
import { buildMonthPicture, composeWeekly, pickWishAlert, wishTag, withoutAmounts } from "@/lib/notificationDigest";
import { wishCategory, wishMonthKey } from "@/lib/wishlist";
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
const list = [wish("w1", "Headphones", 2000), wish("w2", "A trip to Goa", 90000)];

describe("the wishlist closes its loop", () => {
  test("a ready wish is shown on Today once a month", () => {
    expect(wishMonthKey("w1", 12, 2026)).toBe("w1@2026-12");
  });

  test("bought, it is logged in its own category or Shopping", () => {
    expect(wishCategory({ ...list[0], category: "tech" }, ["tech", "shopping"])).toBe("tech");
    expect(wishCategory({ ...list[0], category: "gone" }, ["shopping"])).toBe("shopping");
  });

  test("a week after it is added: \"Still want it?\" — once, and only if nothing is put by", () => {
    const added = new Date(2026, 11, 8, 9).getTime();
    const fresh = [{ ...wish("w1", "Camera", 45000), addedAt: added }];
    const a = pickWishAlert(fresh, "INR", new Set(), NOW)!;
    expect(a.title).toBe("Still want the Camera?");
    expect(a.body).toContain("₹45,000");
    expect(a.url).toBe("/wishlist");
    expect(a.tag).toBe(wishTag("w1"));
    expect(pickWishAlert(fresh, "INR", new Set([a.tag]), NOW)).toBeNull();
    expect(pickWishAlert([{ ...fresh[0], saved: 500 }], "INR", new Set(), NOW)).toBeNull();
    // Too new, or long past its week: nothing.
    expect(pickWishAlert([{ ...fresh[0], addedAt: NOW.getTime() - 86_400_000 }], "INR", new Set(), NOW)).toBeNull();
    expect(pickWishAlert(list, "INR", new Set(), NOW)).toBeNull();
    expect(withoutAmounts(a).body).not.toMatch(/₹/);
  });

  test("the weekly digest says how far along the top one is", () => {
    const m = composeWeekly(p, expenses, new Date(2026, 11, 13, 21), "INR", [{ ...wish("w2", "trip to Goa", 90000), saved: 30000 }]);
    expect(m.body).toMatch(/ On your wishlist: ₹30,000 of ₹90,000 put by for the trip to Goa\.$/);
    expect(composeWeekly(p, expenses, new Date(2026, 11, 13, 21), "INR", list).body).not.toContain("wishlist");
  });
});

describe("WishSlip contract", () => {
  const src = readSource("components/home/WishSlip.tsx");
  test("meets the baseline accessibility contract", () => expectBaselineContract(src));
  test("exports the WishSlip component", () => expect(src).toMatch(/export\s+function\s+WishSlip\b/));
  test("names itself; asks once a month to put some by, and offers buying a ready one", () => {
    expect(src).toContain('aria-label="From your wishlist"');
    expect(src).toContain("ended {money(leftover)} under budget. Put some toward");
    expect(src).toContain("You choose how much.");
    expect(src).toContain('aria-label="How much to put by"');
    expect(src).not.toContain("ask.amount");
    expect(src).toContain("Not now");
    expect(src).toContain("I bought it");
    expect(src).toContain("Not yet");
  });
  test("with roll-over on, last month's leftover is not offered twice", () => {
    expect(src).toContain("!settings.rolloverEnabled && !loading && lastRows.length > 0");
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
    expect(findOnWishlist(items, "  running   SHOES ")).toBe(items[0]);
  });
  test("a word in the note is enough — no exact name needed", () => {
    expect(findOnWishlist(items, "new running gear")).toBe(items[0]);
  });
  test("no note, or a new name, is something new — the price is never a match", () => {
    expect(findOnWishlist(items, "")).toBeNull();
    expect(findOnWishlist(items, "Jacket")).toBeNull();
  });
  test("it never names a wish after its category, and says what is put by", () => {
    const src = readSource("components/afford/AffordSheet.tsx");
    expect(src).toContain('label="What is it?"');
    expect(src).toContain("Already on your wishlist:");
    expect(src).not.toContain("No, something else");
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

describe("the wishlist screen", () => {
  const src = readSource("components/wishlist/WishlistScreen.tsx");
  test("its panel opens on a tap and can always be put away", () => {
    expect(src).toContain("onClick={() => setPickedId(on ? null : i.id)}");
    expect(src).toContain('aria-label="Close"');
    expect(src).toContain('e.key === "Escape" && setPickedId(null)');
  });
  test("nothing on the list changes the daily figure", () => {
    expect(readSource("components/home/useHomeLedger.ts")).not.toContain("wishlist");
    expect(readSource("hooks/useMonthContext.ts")).not.toContain("roomFor");
  });
  test("money is only ever put by on purpose: by hand, or the monthly question", () => {
    expect(src).toContain('label="Put money toward it"');
    expect(src).toContain("Take back");
    expect(src).toContain("WHEN DO YOU WANT IT? (OPTIONAL)");
  });
  test("on an iPad the dock stands beside it, and its plus works", () => {
    expect(readSource("components/home/HomeDock.tsx")).toContain('const SPLIT_ROUTES: readonly string[] = ["/wishlist", "/year"];');
    expect(readSource("components/you/SubScreen.tsx")).toContain("{split && <SplitQuickAdd />}");
  });
});

describe("wishlist writes are not stale and buying is once", () => {
  test("useWishlist writes from the latest snapshot", () => {
    const src = readSource("hooks/useWishlist.ts");
    expect(src).toContain("_getSnapshot()");
    expect(src).not.toContain("all.some(");
    expect(src).toContain("applyBought(");
  });
  test("both buy buttons have an in-flight guard", () => {
    expect(readSource("components/wishlist/WishlistScreen.tsx")).toContain("buying.current");
    expect(readSource("components/home/WishSlip.tsx")).toContain("buying.current");
  });
  test("a ready wish still has its put/take-back section", () => {
    const src = readSource("components/wishlist/WishlistScreen.tsx");
    expect(src).not.toContain('{s.kind !== "ready" && (\n        <section aria-label="Put money toward it"');
    expect(src).toContain("rest > 0 && (");
  });
  test("the bought prompt closes before it buys", () => {
    const src = readSource("components/wishlist/WishBoughtPrompt.tsx");
    expect(src.indexOf("onClose();")).toBeLessThan(src.indexOf("markBought(ask.item.id"));
  });
});
