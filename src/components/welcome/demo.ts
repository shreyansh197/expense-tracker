import { TINTS } from "@/components/home/palette";

/**
 * The three things you can tap on the "your number" screen to see the daily
 * figure move. Each wears its category's colour as a tint and a dot, as
 * everywhere else in the app (the colours come from the home palette, so no
 * raw hex lives in a component, where it is banned).
 */
export const DEMO = [
  { label: "Coffee", amount: 180, tint: TINTS["eat-out"] },
  { label: "Lunch", amount: 450, tint: TINTS["groceries"] },
  { label: "Auto", amount: 90, tint: TINTS["transport"] },
] as const;
