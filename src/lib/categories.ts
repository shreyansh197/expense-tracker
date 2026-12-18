import type { CategoryId, CategoryMeta } from "@/types";
import { categoryId, nextSwatch } from "@/lib/categorySwatches";

export const DEFAULT_CATEGORIES_META: CategoryMeta[] = [
  {
    id: "subscriptions",
    label: "Subscriptions",
    color: "#8B5CF6",
    bgColor: "#8B5CF620",
    icon: "Tv",
  },
  {
    id: "transport",
    label: "Transport",
    color: "#3B82F6",
    bgColor: "#3B82F620",
    icon: "Car",
  },
  {
    id: "groceries",
    label: "Groceries",
    color: "#10B981",
    bgColor: "#10B98120",
    icon: "ShoppingCart",
  },
  {
    id: "eat-out",
    label: "Eat Out / Order",
    color: "#F97316",
    bgColor: "#F9731620",
    icon: "UtensilsCrossed",
  },
  {
    id: "shopping",
    label: "Shopping",
    color: "#EC4899",
    bgColor: "#EC489920",
    icon: "ShoppingBag",
  },
  {
    id: "miscellaneous",
    label: "Miscellaneous",
    color: "#6B7280",
    bgColor: "#6B728020",
    icon: "MoreHorizontal",
  },
  {
    id: "credit-card",
    label: "Credit Card",
    color: "#EF4444",
    bgColor: "#EF444420",
    icon: "CreditCard",
  },
  {
    id: "internet",
    label: "Internet",
    color: "#06B6D4",
    bgColor: "#06B6D420",
    icon: "Wifi",
  },
  {
    id: "sip-nps",
    label: "SIP & NPS",
    color: "#14B8A6",
    bgColor: "#14B8A620",
    icon: "TrendingUp",
  },
];

export const DEFAULT_CATEGORIES: CategoryId[] = DEFAULT_CATEGORIES_META.map((c) => c.id);

export function getAllCategories(customCategories: CategoryMeta[] = [], hiddenDefaults: string[] = []): CategoryMeta[] {
  const defaults = hiddenDefaults.length > 0
    ? DEFAULT_CATEGORIES_META.filter((c) => !hiddenDefaults.includes(c.id))
    : DEFAULT_CATEGORIES_META;
  return [...defaults, ...customCategories];
}

/** Longest category name anywhere in the app (Settings and first run agree). */
export const MAX_CATEGORY_NAME = 32;

/** A category's name: custom first, then a built-in (even a hidden one), else the raw id. */
export function categoryLabel(id: string, custom: CategoryMeta[] = []): string {
  return (
    custom.find((c) => c.id === id)?.label ??
    DEFAULT_CATEGORIES_META.find((c) => c.id === id)?.label ??
    id
  );
}

/** Where an entry with no usable category goes: Miscellaneous if it is visible, else the first visible one. */
export function fallbackCategory(visibleIds: readonly string[]): string {
  return visibleIds.includes("miscellaneous") ? "miscellaneous" : (visibleIds[0] ?? "miscellaneous");
}

/** Quick-add names offered on the Finish setting up card. Each becomes the person's own category. */
export const CATEGORY_SUGGESTIONS = ["Food", "Travel", "Bills", "Shopping", "Health", "Fun"] as const;

/** A new custom category: random-suffix id (never a built-in id), the next free swatch. */
export function newCustomCategory(name: string, existing: readonly CategoryMeta[], rand?: () => number): CategoryMeta {
  const color = nextSwatch(existing.map((c) => c.color));
  return { id: categoryId(name, rand), label: name, color, bgColor: `${color}20`, icon: "Tag" };
}
