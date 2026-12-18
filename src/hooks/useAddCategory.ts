"use client";

import { useCallback } from "react";
import { useSettings } from "@/hooks/useSettings";
import { _getSnapshot as getSettingsSnapshot, isSeeded } from "@/hooks/settingsStore";
import { getAllCategories, newCustomCategory } from "@/lib/categories";
import { cleanName } from "@/lib/fixedCosts";
import type { CategoryMeta, UserSettings } from "@/types";

export type AddCategoryResult = { id: string } | { error: string };

interface Deps {
  snapshot: () => Pick<UserSettings, "customCategories" | "hiddenDefaults">;
  seeded: () => boolean;
  write: (updates: { customCategories: CategoryMeta[] }) => void;
}

/**
 * Add one of the person's own categories. Built from the settings snapshot
 * (never render-time state) and refused until this phone has the account's
 * settings, so a list written here can never replace the real one with empties.
 */
export function addCategory(name: string, deps: Deps): AddCategoryResult {
  const n = cleanName(name);
  if (!n) return { error: "Give it a name." };
  if (!deps.seeded()) return { error: "Couldn't reach your account yet — try again in a moment." };
  const snap = deps.snapshot();
  const clash = getAllCategories(snap.customCategories, snap.hiddenDefaults).some((c) => c.label.toLowerCase() === n.toLowerCase());
  if (clash) return { error: `${n} is already there` };
  const meta = newCustomCategory(n, snap.customCategories ?? []);
  deps.write({ customCategories: [...(snap.customCategories ?? []), meta] });
  return { id: meta.id };
}

export function useAddCategory(): (name: string) => AddCategoryResult {
  const { updateSettings } = useSettings();
  return useCallback(
    (name: string) =>
      addCategory(name, {
        snapshot: getSettingsSnapshot,
        seeded: () => isSeeded(),
        write: (u) => void updateSettings(u),
      }),
    [updateSettings],
  );
}
