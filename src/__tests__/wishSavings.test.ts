import { delayDays, keyWords, matchPurchase, roomFor, roomToReach, wishSavings, whenWords } from "@/lib/wishSavings";
import type { WishItem } from "@/types";

const at = (y: number, m: number, d = 1) => new Date(y, m - 1, d).getTime();
const wish = (id: string, name: string, amount: number, added = at(2026, 9, 3), extra: Partial<WishItem> = {}): WishItem => ({ id, name, amount, addedAt: added, ...extra });
const NOW = new Date(2026, 11, 14);

// Sept–Nov 2026, each with a ₹40,000 budget: left over ₹5,000, ₹0 (went over), ₹8,000.
const months: Record<string, { budget: number; spent: number; count: number }> = {
  "2026-9": { budget: 40000, spent: 35000, count: 40 },
  "2026-10": { budget: 40000, spent: 42000, count: 44 },
  "2026-11": { budget: 40000, spent: 32000, count: 38 },
};
const tally = (m: number, y: number) => months[`${y}-${m}`] ?? { budget: 40000, spent: 0, count: 0 };
const base = { now: NOW, tally, thisMonthLeftover: 3000, typicalLeftover: 4000 };

describe("the wishlist's money", () => {
  test("what months left over since the list began, less what was bought", () => {
    const s = wishSavings({ ...base, wishlist: [wish("cam", "Camera", 45000), wish("hp", "Headphones", 5000, at(2026, 9, 5), { boughtAt: at(2026, 11, 2), fromSavings: 4000 })] });
    expect(s.earned).toBe(13000);
    expect(s.used).toBe(4000);
    expect(s.available).toBe(9000);
    expect(s.months.map((m) => m.leftover)).toEqual([5000, 0, 8000]);
  });

  test("a month with nothing logged isn't a month that saved its whole budget", () => {
    const s = wishSavings({ ...base, wishlist: [wish("cam", "Camera", 45000, at(2026, 6, 1))] });
    expect(s.months.map((m) => `${m.month}`)).toEqual(["9", "10", "11"]);
  });

  test("it fills top-down, and says when the rest should be ready", () => {
    const s = wishSavings({ ...base, wishlist: [wish("hp", "Headphones", 5000), wish("cam", "Camera", 45000)] });
    expect(s.progress[0]).toMatchObject({ saved: 5000, ready: true, readyIn: null });
    // Camera: 8,000 of 45,000 now; needs 37,000 more = 3,000 (Dec) + 4,000 × 9 months.
    expect(s.progress[1]).toMatchObject({ saved: 8000, rest: 37000, ready: false, readyIn: { month: 10, year: 2027 } });
  });

  test("with roll-over on, leftovers go to next month instead, so nothing is saved here", () => {
    const s = wishSavings({ ...base, rollover: true, wishlist: [wish("cam", "Camera", 45000)] });
    expect(s).toMatchObject({ off: "rollover", available: 0, pace: 0 });
    expect(s.progress[0].readyIn).toBeNull();
  });

  test("making room adds to the pace, from the month it starts", () => {
    const list = [wish("cam", "Camera", 45000, at(2026, 9, 3), { room: { perMonth: 6000, since: { month: 12, year: 2026 } } })];
    expect(roomFor(list, 11, 2026)).toBe(0);
    expect(roomFor(list, 12, 2026)).toBe(6000);
    const s = wishSavings({ ...base, wishlist: list });
    expect(s.pace).toBe(10000);
    // 32,000 to go: 3,000 (Dec) + 10,000 × 3 → covered by March's close, ready in April.
    expect(s.progress[0].readyIn).toEqual({ month: 4, year: 2027 });
  });

  test("what a month must keep back to have it by a chosen month", () => {
    const s = wishSavings({ ...base, wishlist: [wish("cam", "Camera", 45000)] });
    // 13,000 saved, 32,000 to go. By April: closes Dec, Jan, Feb, Mar = 4.
    // Coming anyway 3,000 + 4,000 × 3 = 15,000; short 17,000 → 4,250 → 4,300 a month.
    expect(roomToReach(s, 0, { month: 4, year: 2027 }, NOW)).toBe(4300);
    // By next October it comes anyway.
    expect(roomToReach(s, 0, { month: 11, year: 2027 }, NOW)).toBe(0);
  });

  test("how far a spend puts it back", () => {
    expect(delayDays(2000, 4000)).toBe(15);
    expect(delayDays(2000, 0)).toBeNull();
  });
});

describe("recognising the purchase", () => {
  const list = [wish("cam", "Sony camera", 45000), wish("ph", "Phone", 18000)];
  const ess = new Set(["rent", "groceries"]);
  test("a shared word is a match, whatever else the note says", () => {
    expect(matchPurchase(list, { amount: 43000, remark: "bought the camera finally", category: "shopping" }, ess)?.item.id).toBe("cam");
    expect(keyWords("The new A7 camera!")).toEqual(["camera"]);
  });
  test("no word: a chose-to spend near a price is a guess", () => {
    expect(matchPurchase(list, { amount: 17000, remark: "", category: "shopping" }, ess)).toMatchObject({ item: { id: "ph" }, by: "price" });
  });
  test("never the rent, a repeating payment, or small change", () => {
    expect(matchPurchase(list, { amount: 18000, remark: "", category: "rent" }, ess)).toBeNull();
    expect(matchPurchase(list, { amount: 18000, remark: "", category: "shopping", isRecurring: true }, ess)).toBeNull();
    expect(matchPurchase([wish("m", "Mug", 400)], { amount: 400, remark: "", category: "shopping" }, ess)).toBeNull();
  });
  test("months read as a person says them", () => {
    expect(whenWords({ month: 4, year: 2027 }, NOW)).toBe("April");
    expect(whenWords({ month: 4, year: 2028 }, NOW)).toBe("April 2028");
  });
});
