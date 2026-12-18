/**
 * The wishlist's money — only what the person chose to put toward a thing.
 *
 * Each item is in one of three states:
 *
 *   waiting — just added, nothing put toward it yet: a week to be sure
 *   saving  — some of its price is put by
 *   ready   — all of it is
 *
 * Money only arrives when the person says so: once a month, when the last
 * month closed under budget, Today asks "Put some toward the Camera?", and
 * on the wishlist they can add any amount by hand. Nothing is worked out
 * behind their back, and nothing changes the daily figure.
 */
import type { WishItem } from "@/types";
import { addMoney, fromMinor, subMoney, toMinor, type Money } from "./money";

export interface YM {
  month: number;
  year: number;
}

/** Days a new wish waits before it counts as wanted. The 30-day rule, kept short. */
export const WAIT_DAYS = 7;
const DAY = 86_400_000;

const ix = (m: YM) => m.year * 12 + (m.month - 1);

export function activeWishes(list: readonly WishItem[]): WishItem[] {
  return list.filter((i) => !i.boughtAt);
}

/** Bought things, newest first. */
export function boughtWishes(list: readonly WishItem[]): WishItem[] {
  return list.filter((i) => i.boughtAt).sort((a, b) => (b.boughtAt ?? 0) - (a.boughtAt ?? 0));
}

/** Only the fields a wish has today: anything older builds wrote (`room`, `plan`) is dropped. */
export function cleanWish(i: WishItem): WishItem {
  const out: WishItem = { id: i.id, name: i.name, amount: i.amount, addedAt: i.addedAt };
  if (i.category) out.category = i.category;
  if (i.by) out.by = { month: i.by.month, year: i.by.year };
  if (i.saved && i.saved > 0) out.saved = i.saved;
  if (i.boughtAt) out.boughtAt = i.boughtAt;
  if (i.fromSavings && i.fromSavings > 0) out.fromSavings = i.fromSavings;
  return out;
}

/**
 * "YYYY-MM", the same key as `monthKeyOf` in notificationDigest. Written out
 * here because notificationDigest imports this file (a cycle otherwise);
 * wishSavings.test.ts pins the two together.
 */
export const budgetKeyOf = (m: YM): string => `${m.year}-${String(m.month).padStart(2, "0")}`;

/**
 * Buying a wish: the bought stamp, trimmed history, and the month's budget
 * raised by what was put toward it. Pure, so the caller can run it on the
 * latest snapshot. Returns null when there is nothing to do (unknown id, or
 * already bought: a second tap must not raise the budget again).
 */
export function applyBought(
  list: readonly WishItem[],
  budgets: Record<string, number> | undefined,
  salary: number,
  id: string,
  when: YM,
  paid: number | undefined,
  now: number,
  keep = 24,
): { wishlist: WishItem[]; monthlyBudgets?: Record<string, number>; fromSavings: number } | null {
  const it = list.find((i) => i.id === id);
  if (!it || it.boughtAt) return null;
  const fromSavings = Math.min(savedOf(it), paid ?? it.amount);
  const next = list.map((i) => (i.id === id ? { ...i, boughtAt: now, ...(fromSavings > 0 ? { fromSavings } : {}) } : i));
  const old = boughtWishes(next).slice(keep).map((i) => i.id);
  const wishlist = next.filter((i) => !old.includes(i.id)).map(cleanWish);
  if (fromSavings > 0) {
    const key = budgetKeyOf(when);
    const base = budgets?.[key] ?? salary ?? 0;
    return { wishlist, monthlyBudgets: { ...(budgets ?? {}), [key]: addMoney(Number(base) || 0, fromSavings) }, fromSavings };
  }
  return { wishlist, fromSavings };
}

export type WishState =
  | { kind: "waiting"; daysLeft: number }
  | { kind: "saving"; saved: number; rest: number }
  | { kind: "ready" };

export function savedOf(i: WishItem): number {
  return Math.min(i.saved ?? 0, i.amount);
}

export function restOf(i: WishItem): number {
  return Math.max(0, subMoney(i.amount, savedOf(i)));
}

export function wishState(i: WishItem, now: number = Date.now()): WishState {
  const saved = savedOf(i);
  if (saved >= i.amount) return { kind: "ready" };
  const days = Math.floor((now - i.addedAt) / DAY);
  if (saved === 0 && days < WAIT_DAYS) return { kind: "waiting", daysLeft: WAIT_DAYS - days };
  return { kind: "saving", saved, rest: restOf(i) };
}

/** The day a wish's week of waiting ends (epoch ms). */
export function waitEnds(i: WishItem): number {
  return i.addedAt + WAIT_DAYS * DAY;
}

/**
 * With a "by" month: what to put toward it each month from now to get there,
 * rounded up to ₹100. Money is put by at the start of a month, from the one
 * before, so from December "by March" is three goes: January, February, March.
 * Null with no date, or when it is already covered.
 */
export function perMonthFor(i: WishItem, now: Date = new Date()): { amount: number; months: number } | null {
  if (!i.by) return null;
  const rest = restOf(i);
  if (rest <= 0) return null;
  const months = Math.max(1, ix(i.by) - ix({ month: now.getMonth() + 1, year: now.getFullYear() }));
  return { amount: fromMinor((Math.ceil(toMinor(rest) / months / 10_000) * 10_000) as Money), months };
}

/** The months a person can pick for "by when": next month to a year out. */
export function byChoices(now: Date = new Date(), count = 12): YM[] {
  return Array.from({ length: count }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() + 1 + k, 1);
    return { month: d.getMonth() + 1, year: d.getFullYear() };
  });
}

/**
 * The once-a-month question. Last month closed `leftover` under budget; the
 * question is about the first thing on the list that still needs money
 * (the person can pick another). It never proposes an amount to move —
 * how much is theirs to say. Null when there is nothing to ask.
 */
export function monthlyAsk(list: readonly WishItem[], leftover: number): { item: WishItem } | null {
  if (!(leftover >= 100)) return null;
  const item = activeWishes(list).find((i) => restOf(i) > 0);
  return item ? { item } : null;
}

/**
 * A few round amounts to tap instead of typing: ₹500, ₹1,000, ₹2,000,
 * ₹5,000 — only those the month left and the thing still needs. Small on
 * purpose: they are a start, never "all of it".
 */
export function askChips(leftover: number, rest: number): number[] {
  return [500, 1000, 2000, 5000].filter((n) => n <= leftover && n <= rest);
}

/** The month before `at`. */
export function monthBefore(at: YM): YM {
  return at.month === 1 ? { month: 12, year: at.year - 1 } : { month: at.month - 1, year: at.year };
}

// ── Telling a bought thing apart ───────────────────────────────────

const STOP = new Set([
  "the", "and", "for", "new", "one", "with", "from", "buy", "bought", "got", "get", "set", "pair", "some",
  "online", "store", "shop", "order", "ordered", "gift", "item", "thing", "stuff", "pack", "box",
]);

/** The words in a name or a note that can tell one thing from another. */
export function keyWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !STOP.has(w));
}

/**
 * Was a spend one of the wishes? Only when its note shares a word with the
 * wish's name ("sony a7 camera" → "Camera"). No guessing from the price:
 * an unrelated ₹40,000 bill shouldn't ask about the camera. Recurring
 * payments are never a wish.
 */
export function matchPurchase(
  active: readonly WishItem[],
  spend: { remark: string; isRecurring?: boolean },
): WishItem | null {
  if (spend.isRecurring) return null;
  const said = new Set(keyWords(spend.remark));
  if (!said.size) return null;
  return active.find((i) => keyWords(i.name).some((w) => said.has(w))) ?? null;
}

/** "January", or "January 2028" when it is a year or more away (or past). */
export function whenWords(at: YM, now: Date = new Date()): string {
  const name = new Date(at.year, at.month - 1, 1).toLocaleString("en", { month: "long" });
  const away = ix(at) - ix({ month: now.getMonth() + 1, year: now.getFullYear() });
  return away >= 0 && away < 12 ? name : `${name} ${at.year}`;
}
