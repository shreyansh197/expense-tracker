/**
 * The wishlist's money.
 *
 * There is no separate pot to pay into and nothing to log. Each month that
 * closes under its budget leaves something over; from the month the first
 * wish was added, what months leave over is "saved for your wishlist". It
 * fills the list top-down, in the order the person keeps it. Buying a wish
 * takes its share back out (`fromSavings`), and that much is added to the
 * month of the purchase's budget, so a thing paid for by past months does
 * not count against this one.
 *
 * Two levers make a wish arrive sooner, both the person's own: spend less
 * (every rupee under budget lands here), and "make room" — a monthly amount
 * kept out of the daily figure, so the month ends further under.
 *
 * With roll-over on, what a month leaves goes into next month's budget
 * instead; it can't be in both places, so the wishlist saves nothing then.
 */
import type { WishItem } from "@/types";
import { addMoney, fromMinor, mulMoney, subMoney, sumMoney, toMinor, type Money } from "./money";

export interface YM {
  month: number;
  year: number;
}

const ix = (m: YM) => m.year * 12 + (m.month - 1);
const fromIx = (i: number): YM => ({ month: (i % 12) + 1, year: Math.floor(i / 12) });

export function activeWishes(list: readonly WishItem[]): WishItem[] {
  return list.filter((i) => !i.boughtAt);
}

/** Bought things, newest first. */
export function boughtWishes(list: readonly WishItem[]): WishItem[] {
  return list.filter((i) => i.boughtAt).sort((a, b) => (b.boughtAt ?? 0) - (a.boughtAt ?? 0));
}

/** What "make room" keeps out of a month's daily figure, across the list. */
export function roomFor(list: readonly WishItem[] | undefined, month: number, year: number): number {
  if (!list) return 0;
  const at = ix({ month, year });
  return sumMoney(activeWishes(list).filter((i) => i.room && ix(i.room.since) <= at).map((i) => i.room!.perMonth));
}

export interface WishProgress {
  item: WishItem;
  /** Of what is saved, how much is this one's (the list fills top-down). */
  saved: number;
  /** What it still needs. */
  rest: number;
  /** All of it is saved. */
  ready: boolean;
  /** The month it should be ready at the pace months leave over; null when there is no pace. */
  readyIn: YM | null;
}

export interface WishSavings {
  /** Why nothing is saved, if nothing can be. */
  off: "rollover" | null;
  /** The first month that counts: when the first wish went on the list. */
  since: YM | null;
  /** Closed months that counted, with what each left over (0 when it went over). */
  months: (YM & { leftover: number })[];
  /** Everything months have left over since `since`. */
  earned: number;
  /** What bought wishes took back out. */
  used: number;
  /** What is there now. */
  available: number;
  /** What this month looks like leaving over when it closes. */
  thisMonth: number;
  /** What a month leaves over from now on: the usual leftover, plus any room made. */
  pace: number;
  /** The list, top-down. */
  progress: WishProgress[];
}

export interface SavingsInput {
  wishlist: readonly WishItem[];
  now: Date;
  /** A closed month's full budget, what was spent in it and how many entries. */
  tally: (month: number, year: number) => { budget: number; spent: number; count: number };
  /** What the current month should leave over at this pace (≥ 0). */
  thisMonthLeftover: number;
  /** What an ordinary month leaves over; undefined when there is no history. */
  typicalLeftover?: number;
  rollover?: boolean;
}

export function wishSavings(input: SavingsInput): WishSavings {
  const { wishlist, now } = input;
  const current: YM = { month: now.getMonth() + 1, year: now.getFullYear() };
  const active = activeWishes(wishlist);
  const used = sumMoney(wishlist.filter((i) => i.boughtAt).map((i) => i.fromSavings ?? 0));
  const firstAdded = wishlist.length ? Math.min(...wishlist.map((i) => i.addedAt)) : null;
  const since = firstAdded === null ? null : { month: new Date(firstAdded).getMonth() + 1, year: new Date(firstAdded).getFullYear() };

  const months: (YM & { leftover: number })[] = [];
  if (since && !input.rollover) {
    for (let i = ix(since); i < ix(current); i++) {
      const m = fromIx(i);
      const t = input.tally(m.month, m.year);
      // A month with nothing logged says nothing: it isn't a month of
      // spending nothing, so it can't have saved its whole budget.
      if (!(t.budget > 0) || t.count === 0) continue;
      months.push({ ...m, leftover: Math.max(0, subMoney(t.budget, t.spent)) });
    }
  }
  const earned = sumMoney(months.map((m) => m.leftover));
  const available = Math.max(0, subMoney(earned, used));
  const off = input.rollover ? "rollover" : null;
  const thisMonth = off ? 0 : Math.max(0, input.thisMonthLeftover);
  const pace = off ? 0 : addMoney(Math.max(0, input.typicalLeftover ?? 0), roomFor(wishlist, current.month === 12 ? 1 : current.month + 1, current.month === 12 ? current.year + 1 : current.year));

  // Fill top-down with what is there; then walk forward month by month for
  // when each of the rest is covered.
  let pool: number = toMinor(available);
  let needAbove = 0;
  const progress: WishProgress[] = active.map((item) => {
    const price: number = toMinor(item.amount);
    const take = Math.min(price, pool);
    pool -= take;
    const rest = price - take;
    needAbove += rest;
    let readyIn: YM | null = null;
    if (rest > 0) {
      const first = toMinor(thisMonth);
      const per = toMinor(pace);
      if (first >= needAbove) readyIn = fromIx(ix(current) + 1);
      else if (per > 0) {
        const k = Math.ceil((needAbove - first) / per);
        if (k <= 120) readyIn = fromIx(ix(current) + 1 + k);
      }
    }
    return { item, saved: fromMinor(take as Money), rest: fromMinor(rest as Money), ready: rest === 0, readyIn };
  });

  return { off, since, months, earned, used, available, thisMonth, pace, progress };
}

/**
 * "Make room for it": what a month must keep back, on top of what months
 * already leave over, for the wish at `index` to be ready by `by`.
 * Rounded up to a hundred; 0 when it is on its way by then anyway.
 */
export function roomToReach(s: WishSavings, index: number, by: YM, now: Date): number {
  const p = s.progress[index];
  if (!p || p.ready) return 0;
  const current = ix({ month: now.getMonth() + 1, year: now.getFullYear() });
  const closes = ix(by) - current; // this month's close and each one after, before `by` starts
  if (closes < 1) return 0;
  const needAbove = sumMoney(s.progress.slice(0, index + 1).map((x) => x.rest));
  const coming = addMoney(s.thisMonth, s.pace * (closes - 1));
  const short = subMoney(needAbove, coming);
  if (short <= 0) return 0;
  return Math.ceil(short / closes / 100) * 100;
}

/** How many days a spend of `amount` puts the wishlist back, at the pace months leave over. */
export function delayDays(amount: number, pace: number): number | null {
  if (!(pace > 0) || !(amount > 0)) return null;
  return Math.max(1, Math.round(amount / (pace / 30)));
}

// ── Recognising a purchase ─────────────────────────────────────────

const STOP = new Set(["the", "and", "for", "new", "buy", "bought", "with", "from", "set", "pair", "one", "got", "paid"]);

/** The words in a name or note that could identify a thing: three letters or more, no filler. */
export function keyWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/**
 * Was this spend one of the wishes? A shared word between the note and the
 * name is a match ("sony camera" and "Camera"). With no such word, a spend
 * in a chose-to category within a fifth of a wish's price is a guess the
 * person confirms — never a bill or a repeating payment, which a phone the
 * same price as the rent should not be mistaken for.
 */
export function matchPurchase(
  active: readonly WishItem[],
  spend: { amount: number; remark?: string; category: string; isRecurring?: boolean },
  essentials: ReadonlySet<string>,
): { item: WishItem; by: "name" | "price" } | null {
  if (spend.isRecurring) return null;
  const said = new Set(keyWords(spend.remark ?? ""));
  if (said.size) {
    const byName = active.find((i) => keyWords(i.name).some((w) => said.has(w)));
    if (byName) return { item: byName, by: "name" };
  }
  if (essentials.has(spend.category) || spend.amount < 500) return null;
  const near = nearestByPrice(active, spend.amount);
  return near ? { item: near, by: "price" } : null;
}

/** The wish whose price is closest to `amount`, if it is within a fifth of it. */
export function nearestByPrice(items: readonly WishItem[], amount: number): WishItem | null {
  const gap = (i: WishItem) => Math.abs(subMoney(amount, i.amount));
  return items.filter((i) => gap(i) <= mulMoney(i.amount, 0.2)).sort((a, b) => gap(a) - gap(b))[0] ?? null;
}

/** "April", or "April 2028" when it isn't within the next eleven months. */
export function whenWords(at: YM, now: Date = new Date()): string {
  const name = new Date(at.year, at.month - 1, 1).toLocaleString("en", { month: "long" });
  const away = ix(at) - ix({ month: now.getMonth() + 1, year: now.getFullYear() });
  return away >= 0 && away < 12 ? name : `${name} ${at.year}`;
}
