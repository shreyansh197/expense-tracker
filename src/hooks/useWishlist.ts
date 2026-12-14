"use client";

import { useCallback, useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { makeWish } from "@/lib/wishlist";
import { activeWishes, boughtWishes, cleanWish, savedOf, type YM } from "@/lib/wishSavings";
import { addMoney, fromMinor, toMinor } from "@/lib/money";
import { monthKeyOf } from "@/lib/notificationDigest";
import { MAX_WISHLIST } from "@/lib/validators";
import type { WishItem } from "@/types";

/** Bought things kept as history; older ones drop off so the list stays small. */
const KEEP_BOUGHT = 24;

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
    (id: string, f: (i: WishItem) => WishItem) => write(all.map((i) => (i.id === id ? f(i) : i))),
    [all, write],
  );

  const add = useCallback(
    (name: string, amount: number, category?: string, by?: YM): WishItem | string => {
      if (all.length >= MAX_WISHLIST) return `The list holds ${MAX_WISHLIST} things. Remove one first.`;
      const made = makeWish(name, amount, crypto.randomUUID(), Date.now(), category);
      if (!made) return "Give it a name and an amount.";
      const item = by ? { ...made, by } : made;
      write([...all, item]);
      return item;
    },
    [all, write],
  );

  const remove = useCallback((id: string) => write(all.filter((i) => i.id !== id)), [all, write]);

  const restore = useCallback(
    (item: WishItem) => {
      if (all.some((i) => i.id === item.id)) return;
      write([...all, item]);
    },
    [all, write],
  );

  const moveToTop = useCallback(
    (id: string) => {
      const it = all.find((i) => i.id === id);
      if (!it) return;
      write([it, ...all.filter((i) => i.id !== id)]);
    },
    [all, write],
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
      const it = all.find((i) => i.id === id);
      if (!it) return 0;
      const fromSavings = Math.min(savedOf(it), paid ?? it.amount);
      const next = all.map((i) => (i.id === id ? { ...i, boughtAt: Date.now(), ...(fromSavings > 0 ? { fromSavings } : {}) } : i));
      const old = boughtWishes(next).slice(KEEP_BOUGHT).map((i) => i.id);
      const trimmed = next.filter((i) => !old.includes(i.id)).map(cleanWish);
      if (fromSavings > 0) {
        const key = monthKeyOf(when.month, when.year);
        const base = settings.monthlyBudgets?.[key] ?? settings.salary ?? 0;
        void updateSettings({
          wishlist: trimmed,
          monthlyBudgets: { ...(settings.monthlyBudgets ?? {}), [key]: addMoney(Number(base) || 0, fromSavings) },
        });
      } else {
        write(trimmed);
      }
      return fromSavings;
    },
    [all, settings.monthlyBudgets, settings.salary, updateSettings, write],
  );

  return { items, bought, add, remove, restore, moveToTop, putToward, setBy, markBought };
}
