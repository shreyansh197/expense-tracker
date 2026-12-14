"use client";

import { useCallback, useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { makeWish } from "@/lib/wishlist";
import { activeWishes, boughtWishes } from "@/lib/wishSavings";
import { addMoney } from "@/lib/money";
import { monthKeyOf } from "@/lib/notificationDigest";
import { MAX_WISHLIST } from "@/lib/validators";
import type { WishItem } from "@/types";

/** Bought things kept as history; older ones drop off so the list stays small. */
const KEEP_BOUGHT = 24;

/**
 * The wishlist, kept in the workspace settings so every phone sees the same
 * one. `items` is what is still wanted, in the order the person keeps it —
 * the top one fills first. `bought` is what they got, newest first.
 */
export function useWishlist() {
  const { settings, updateSettings } = useSettings();
  const all = useMemo(() => settings.wishlist ?? [], [settings.wishlist]);
  const items = useMemo(() => activeWishes(all), [all]);
  const bought = useMemo(() => boughtWishes(all), [all]);

  const write = useCallback((next: WishItem[]) => void updateSettings({ wishlist: next }), [updateSettings]);

  const add = useCallback(
    (name: string, amount: number, category?: string): WishItem | string => {
      if (all.length >= MAX_WISHLIST) return `The list holds ${MAX_WISHLIST} things. Remove one first.`;
      const item = makeWish(name, amount, crypto.randomUUID(), Date.now(), category);
      if (!item) return "Give it a name and an amount.";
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

  /** First in line: it fills before the others. */
  const moveToTop = useCallback(
    (id: string) => {
      const it = all.find((i) => i.id === id);
      if (!it) return;
      write([it, ...all.filter((i) => i.id !== id)]);
    },
    [all, write],
  );

  /** Keep `perMonth` out of the daily figure from this month, for this wish; 0 stops it. */
  const setRoom = useCallback(
    (id: string, perMonth: number) => {
      const now = new Date();
      write(
        all.map((i) => {
          if (i.id !== id) return i;
          const { room: _drop, ...rest } = i;
          void _drop;
          return perMonth > 0 ? { ...rest, room: { perMonth, since: { month: now.getMonth() + 1, year: now.getFullYear() } } } : rest;
        }),
      );
    },
    [all, write],
  );

  /**
   * Bought. It moves to "Got it", its room stops, and `fromSavings` — the
   * part paid by what earlier months left over — is added to the budget of
   * the month it was bought in, so that month's figure carries only the rest.
   */
  const markBought = useCallback(
    (id: string, fromSavings: number, when: { month: number; year: number }) => {
      const now = Date.now();
      const next = all.map((i) => {
        if (i.id !== id) return i;
        const { room: _drop, ...rest } = i;
        void _drop;
        return { ...rest, boughtAt: now, ...(fromSavings > 0 ? { fromSavings } : {}) };
      });
      // Only the newest bought ones stay as history.
      const old = boughtWishes(next).slice(KEEP_BOUGHT).map((i) => i.id);
      const trimmed = next.filter((i) => !old.includes(i.id));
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
    },
    [all, settings.monthlyBudgets, settings.salary, updateSettings, write],
  );

  return { items, bought, add, remove, restore, moveToTop, setRoom, markBought };
}
