"use client";

import { useCallback, useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { makeWish } from "@/lib/wishlist";
import { _getSnapshot } from "./settingsStore";
import { activeWishes, applyBought, boughtWishes, cleanWish, type YM } from "@/lib/wishSavings";
import { addMoney, fromMinor, toMinor } from "@/lib/money";
import { MAX_WISHLIST } from "@/lib/validators";
import type { WishItem } from "@/types";

/** Bought things kept as history; older ones drop off so the list stays small. */
const KEEP_BOUGHT = 24;

/**
 * Writes read the store's latest snapshot, not a render's `all`: two taps in
 * one frame (Remove then Undo, a double buy) must see each other.
 */
const latest = (): WishItem[] => _getSnapshot().wishlist ?? [];

/**
 * The wishlist, kept in the workspace settings so every phone sees the same
 * one. `items` is what is still wanted, in the order the person keeps it;
 * `bought` is what they got, newest first.
 */
export function useWishlist() {
  const { settings, updateSettings } = useSettings();
  const all = useMemo(() => settings.wishlist ?? [], [settings.wishlist]);
  const items = useMemo(() => activeWishes(all), [all]);
  const bought = useMemo(() => boughtWishes(all), [all]);

  // Every write goes through cleanWish, so fields older builds left behind never reach the server.
  const write = useCallback((next: WishItem[]) => void updateSettings({ wishlist: next.map(cleanWish) }), [updateSettings]);
  const change = useCallback(
    (id: string, f: (i: WishItem) => WishItem) => write(latest().map((i) => (i.id === id ? f(i) : i))),
    [write],
  );

  const add = useCallback(
    (name: string, amount: number, category?: string, by?: YM): WishItem | string => {
      const cur = latest();
      if (cur.length >= MAX_WISHLIST) return `The list holds ${MAX_WISHLIST} things. Remove one first.`;
      const made = makeWish(name, amount, crypto.randomUUID(), Date.now(), category);
      if (!made) return "Give it a name and an amount.";
      const item = by ? { ...made, by } : made;
      write([...cur, item]);
      return item;
    },
    [write],
  );

  const remove = useCallback((id: string) => write(latest().filter((i) => i.id !== id)), [write]);

  const restore = useCallback(
    (item: WishItem) => {
      const cur = latest();
      if (cur.some((i) => i.id === item.id)) return;
      write([...cur, item]);
    },
    [write],
  );

  const moveToTop = useCallback(
    (id: string) => {
      const cur = latest();
      const it = cur.find((i) => i.id === id);
      if (!it) return;
      write([it, ...cur.filter((i) => i.id !== id)]);
    },
    [write],
  );

  /** Put `amount` toward it (negative takes some back). Never below zero. */
  const putToward = useCallback(
    (id: string, amount: number) =>
      change(id, (i) => ({ ...i, saved: Math.min(i.amount, Math.max(0, fromMinor(toMinor(addMoney(i.saved ?? 0, amount))))) })),
    [change],
  );

  /** When they'd like it; null clears the date. */
  const setBy = useCallback(
    (id: string, by: YM | null) =>
      change(id, (i) => {
        const { by: _old, ...rest } = i;
        void _old;
        return by ? { ...rest, by } : rest;
      }),
    [change],
  );

  /**
   * Bought, in `when`. What was put toward it paid for that part, so that
   * much is added to that month's budget: the month carries only the rest.
   * `paid` is what it actually cost, when that is known (a logged spend);
   * savings never cover more than that. Returns what came from savings.
   */
  const markBought = useCallback(
    (id: string, when: YM, paid?: number): number => {
      const snap = _getSnapshot();
      const done = applyBought(snap.wishlist ?? [], snap.monthlyBudgets, snap.salary ?? 0, id, when, paid, Date.now(), KEEP_BOUGHT);
      if (!done) return 0;
      if (done.monthlyBudgets) void updateSettings({ wishlist: done.wishlist, monthlyBudgets: done.monthlyBudgets });
      else write(done.wishlist);
      return done.fromSavings;
    },
    [updateSettings, write],
  );

  return { items, bought, add, remove, restore, moveToTop, putToward, setBy, markBought };
}
