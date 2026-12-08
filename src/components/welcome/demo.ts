import { TINTS } from "@/components/home/palette";

/**
 * The three things you can tap on the "your number" screen to see the daily
 * figure move. Each wears its category's colour, as everywhere else in the
 * app. Kept in a .ts file so the hex for white-on-tint text lives outside a
 * component (where raw colours are banned).
 */
export const DEMO = [
  { label: "Coffee", amount: 180, tint: TINTS["eat-out"] },
  { label: "Lunch", amount: 450, tint: TINTS["groceries"] },
  { label: "Auto", amount: 90, tint: TINTS["transport"] },
] as const;

/** White reads on every category tint; the tints are chosen for it. */
export const ON_TINT = "#ffffff";
