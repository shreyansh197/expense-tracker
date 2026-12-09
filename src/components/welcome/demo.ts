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

/**
 * Quick-pick monthly budgets on the sign-in budget step, per supported
 * currency. The middle value is also the field's placeholder and the
 * worked example under it. A currency with no entry shows no chips.
 */
export const BUDGET_PRESETS: Record<string, readonly number[]> = {
  INR: [25000, 40000, 60000],
  USD: [1500, 2500, 4000],
  EUR: [1500, 2500, 4000],
  GBP: [1200, 2000, 3500],
};
