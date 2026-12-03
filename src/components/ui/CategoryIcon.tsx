import {
  Tv, Car, ShoppingCart, UtensilsCrossed, ShoppingBag,
  MoreHorizontal, CreditCard, Wifi, TrendingUp, Tag, Package,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** Icon-name strings stored on categories (lib/categories.ts) → lucide components. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Tv, Car, ShoppingCart, UtensilsCrossed, ShoppingBag,
  MoreHorizontal, CreditCard, Wifi, TrendingUp, Tag, Package,
};

interface CategoryIconProps {
  /** Icon name from the category meta. Unknown names fall back to a tag. */
  icon?: string;
  /** Category colour (hex or CSS variable). */
  color?: string;
  /** Edge length in px. */
  size?: number;
  className?: string;
}

/**
 * The one way a category is drawn next to a row: its icon on a soft tint of its
 * own colour. Category colours are user data and can be loud, so they are never
 * used as a solid fill behind text — only as this tint, a dot, or a chart mark.
 * Decorative: the row's text carries the category name.
 */
export function CategoryIcon({ icon, color, size = 36, className }: CategoryIconProps) {
  const Icon = (icon && CATEGORY_ICONS[icon]) || Tag;
  const c = color || "var(--category-fallback)";
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-ui-md ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        background: `color-mix(in srgb, ${c} 16%, transparent)`,
        color: `color-mix(in srgb, ${c} 78%, var(--text-primary))`,
      }}
    >
      <Icon size={Math.round(size * 0.47)} strokeWidth={1.9} />
    </span>
  );
}
