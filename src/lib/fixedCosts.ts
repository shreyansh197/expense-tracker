/**
 * The fixed costs asked for at first run: "what goes out whatever happens".
 *
 * Each becomes a monthly recurring rule. It needs a category, and asking for
 * one would turn a 20-second question into a form, so the name decides: an
 * SIP goes to SIP & NPS, Netflix to Subscriptions. A name that matches
 * nothing — "Rent", "Maid", "EMI" — becomes a category of its own, which is
 * what anyone would make by hand anyway.
 */

import type { CategoryMeta } from "@/types";

const KNOWN: [RegExp, string][] = [
  [/\b(sip|nps|mutual|mf|ppf|elss|rd)\b/i, "sip-nps"],
  [/internet|wifi|wi-fi|broadband|fibre|fiber|airtel|jio|act\b|phone|mobile|postpaid|recharge/i, "internet"],
  [/netflix|prime|hotstar|ott|spotify|youtube|apple|icloud|google one|zee5|sonyliv|subscription/i, "subscriptions"],
  [/credit ?card|\bcc\b/i, "credit-card"],
  [/metro|bus pass|petrol|fuel|cab|commute|transport/i, "transport"],
  [/grocer|milk|vegetable|ration/i, "groceries"],
];

/** Suggestions shown as chips; tapping one fills the name. */
export const FIXED_SUGGESTIONS = ["Rent", "EMI", "SIP", "Internet", "Phone", "OTT", "Gym", "Insurance"] as const;

export function cleanName(name: string): string {
  const s = name.replace(/\s+/g, " ").trim().slice(0, 40);
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/**
 * The category for a fixed cost: an existing one whose name matches, a
 * built-in the name points at, or null — meaning "make one called this".
 */
export function categoryForFixed(name: string, categories: readonly CategoryMeta[]): string | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  const same = categories.find((c) => c.label.toLowerCase() === n || c.id === n);
  if (same) return same.id;
  const ids = new Set(categories.map((c) => c.id));
  for (const [re, id] of KNOWN) if (re.test(n) && ids.has(id)) return id;
  return null;
}

/** Clamp a typed day of the month to 1–31; empty or nonsense is null. */
export function dayOfMonth(text: string): number | null {
  const d = Number.parseInt(text, 10);
  return Number.isInteger(d) && d >= 1 && d <= 31 ? d : null;
}
