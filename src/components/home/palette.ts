/**
 * Category colours for the Home screen.
 *
 * The app's stored category colours are bright (#F97316, #8B5CF6…), which is
 * right for chips on a white dashboard but washes out on warm paper — and
 * the Add form fills the whole screen with the category's colour, so it has
 * to be a colour you can read white text on.
 *
 * So the nine built-in categories get a deeper tint here. Custom categories
 * keep the colour the user picked, darkened only if it is too light to carry
 * white text.
 */
import type { CategoryId, CategoryMeta } from "@/types";

export const TINTS: Record<string, string> = {
  // Ochre, not red: red is reserved for "over", and Eat Out used to be the
  // exact same colour, so a day of meals out read as a day over budget.
  "eat-out": "#7D6300",
  transport: "#2A50C0",
  groceries: "#23744F",
  shopping: "#A8306F",
  miscellaneous: "#4A473F",
  subscriptions: "#6A43C2",
  // Slate: a card bill is a payment, not an alarm.
  "credit-card": "#4E5A6E",
  internet: "#1F5F86",
  "sip-nps": "#0F7373",
};

const FALLBACK = "#4A473F";

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** WCAG relative luminance, 0–1. */
function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of white text on a colour (WCAG). */
export function whiteOn(rgb: [number, number, number]): number {
  return 1.05 / (luminance(rgb) + 0.05);
}

/**
 * White on the colour itself has to clear 4.5:1, and so does white on the
 * faint chips drawn over it in the Add form — which takes about 5.5:1 on
 * the colour underneath.
 */
const MIN_WHITE = 5.5;

/**
 * Darken a colour until white text on it is comfortable. Anything already
 * dark enough is returned untouched, so a user's deliberate dark red stays
 * exactly as they set it.
 */
function deepen(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return FALLBACK;
  if (whiteOn(rgb) >= MIN_WHITE) return hex.startsWith("#") ? hex : `#${hex}`;
  let out = rgb;
  for (let k = 0.98; k > 0.2 && whiteOn(out) < MIN_WHITE; k -= 0.02) {
    out = rgb.map((v) => Math.round(v * k)) as [number, number, number];
  }
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The colour to paint a category on the Home screen. */
export function homeColor(id: CategoryId, meta?: CategoryMeta): string {
  const tint = TINTS[id];
  if (tint) return tint;
  if (meta?.color) return deepen(meta.color);
  return FALLBACK;
}

/** Build the whole map once, so components can look colours up by id. */
export function buildHomeColors(categories: CategoryMeta[]): Record<string, string> {
  return Object.fromEntries(categories.map((c) => [c.id, homeColor(c.id, c)]));
}
