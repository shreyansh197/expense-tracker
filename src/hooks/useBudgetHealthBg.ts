"use client";

import { useEffect } from "react";
import { useCalculationsContext } from "@/contexts/CalculationsContext";
import { usePathname } from "next/navigation";
import { useTheme } from "@/components/providers/ThemeProvider";
import { updateBrowserThemeColor } from "@/lib/browserThemeColor";

/**
 * Writes --page-bg on <html> based on current budget health band.
 * Business routes use a cool-slate background instead of warm-terrain.
 *
 * Health bands (personal) — a barely-there temperature shift of the page colour.
 * The page must always stay within a hair of `--background` so sticky bars and
 * cards keep their contrast relationship:
 *   0–60%   → paper   #F6F3EE
 *   60–80%  → #F6F1EA
 *   80–95%  → #F6EEE5
 *   95%+    → #F6EBE2
 *
 * The body background transition handles the smooth drift.
 * prefers-reduced-motion is handled by the CSS rule in globals.css.
 */

const PERSONAL_BANDS = [
  { threshold: 60,  value: "#F6F3EE" }, // paper — healthy
  { threshold: 80,  value: "#F6F1EA" }, // approaching — a touch warmer
  { threshold: 95,  value: "#F6EEE5" }, // warning — warm sand
  { threshold: Infinity, value: "#F6EBE2" }, // over budget — faint terracotta
] as const;

const DARK_PERSONAL_BANDS = [
  { threshold: 60,  value: "#0C0D10" }, // ink — healthy
  { threshold: 80,  value: "#0E0D10" }, // approaching — slight warmth
  { threshold: 95,  value: "#100D0F" }, // warning — subtle plum
  { threshold: Infinity, value: "#130D0E" }, // over budget — deep ember tint
] as const;

const BIZ_BG = "#F1F4F7"; // cool slate — professional, not warm
const DARK_BIZ_BG = "#0B0E12";

export function useBudgetHealthBg(): void {
  const { budgetUsedPercent } = useCalculationsContext();
  const pathname = usePathname();
  const { resolved: resolvedTheme } = useTheme();

  useEffect(() => {
    const isBizRoute = pathname.startsWith("/business");
    const isDark = resolvedTheme === "dark";

    let bg: string;
    if (isBizRoute) {
      bg = isDark ? DARK_BIZ_BG : BIZ_BG;
    } else if (isDark) {
      const band = DARK_PERSONAL_BANDS.find((b) => budgetUsedPercent < b.threshold);
      bg = band?.value ?? "#130D0E";
    } else {
      const band = PERSONAL_BANDS.find((b) => budgetUsedPercent < b.threshold);
      bg = band?.value ?? "#F6EBE2";
    }

    document.documentElement.style.setProperty("--page-bg", bg);
    document.body.style.transition = "background-color 0.8s ease";
    updateBrowserThemeColor();
    return () => {
      document.documentElement.style.removeProperty("--page-bg");
      updateBrowserThemeColor();
    };
  }, [budgetUsedPercent, pathname, resolvedTheme]);
}
