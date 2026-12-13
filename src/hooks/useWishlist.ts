"use client";

import { useCallback, useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { makeWish } from "@/lib/wishlist";
import { MAX_WISHLIST } from "@/lib/validators";
import type { WishItem } from "@/types";
import { markDiscovered } from "@/lib/discover";

/** The wishlist, kept in the workspace settings so every phone sees the same one. */
export function useWishlist() {
  const { settings, updateSettings } = useSettings();
  const items = useMemo(() => settings.wishlist ?? [], [settings.wishlist]);

  const add = useCallback(
    (name: string, amount: number, category?: string): WishItem | string => {
      if (items.length >= MAX_WISHLIST) return `The list holds ${MAX_WISHLIST} things. Remove one first.`;
      const item = makeWish(name, amount, crypto.randomUUID(), Date.now(), category);
      if (!item) return "Give it a name and an amount.";
      void updateSettings({ wishlist: [...items, item] });
      markDiscovered("wish");
      return item;
    },
    [items, updateSettings],
  );

  const remove = useCallback(
    (id: string) => void updateSettings({ wishlist: items.filter((i) => i.id !== id) }),
    [items, updateSettings],
  );

  const restore = useCallback(
    (item: WishItem) => {
      if (items.some((i) => i.id === item.id)) return;
      void updateSettings({ wishlist: [...items, item] });
    },
    [items, updateSettings],
  );

  return { items, add, remove, restore };
}
