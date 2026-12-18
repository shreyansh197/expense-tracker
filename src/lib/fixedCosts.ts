/**
 * Common fixed costs offered as quick-fill names on the Finish setting up
 * card. The name preselects one of the person's own categories when it
 * matches one (an SIP to SIP & NPS, Netflix to Subscriptions); otherwise the
 * rule form simply starts on their first category and they pick.
 */

import type { CategoryMeta } from "@/types";
import { MAX_CATEGORY_NAME } from "@/lib/categories";

const KNOWN: [RegExp, string][] = [
  [/\b(sip|nps|mutual|mf|ppf|elss|rd)\b/i, "sip-nps"],
  [/internet|wifi|wi-fi|broadband|fibre|fiber|airtel|jio|act\b|phone|mobile|postpaid|recharge/i, "internet"],
  [/netflix|prime|hotstar|ott|spotify|youtube|apple|icloud|google one|zee5|sonyliv|subscription/i, "subscriptions"],
  [/credit ?card|\bcc\b/i, "credit-card"],
  [/metro|bus pass|petrol|fuel|cab|commute|transport/i, "transport"],
  [/grocer|milk|vegetable|ration/i, "groceries"],
];

/** Suggestions shown as chips; tapping one fills the name. */
export const FIXED_SUGGESTIONS = ["SIP", "EMI", "Rent", "Insurance", "Subscriptions", "Other"] as const;

export function cleanName(name: string): string {
  const s = name.replace(/\s+/g, " ").trim().slice(0, MAX_CATEGORY_NAME);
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

/**
 * What the Finish setting up form needs before it can save, in plain words
 * and in the order the fields run: how much, which day, which category.
 * Null when those are in place (the rule's own checks run after).
 */
export function setupRuleProblem(a: {
  amount: string;
  frequency: string;
  day: string;
  category: string;
  categories: readonly { id: string }[];
}): string | null {
  const value = Number(a.amount);
  if (!Number.isFinite(value) || value <= 0) return "Enter how much it is.";
  if (a.frequency === "monthly" && a.day.trim() === "") return "Which day of the month is it due?";
  if (!a.category || !a.categories.some((c) => c.id === a.category)) return "Pick a category, or tap + to make one.";
  return null;
}
