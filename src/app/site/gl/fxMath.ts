/**
 * Pure helpers for the GSAP effects (fx.ts). No DOM, no GSAP: unit-tested in
 * src/__tests__/landingGl.contract.test.ts.
 */

/* ── ledger count-ups ─────────────────────────────────────────── */

export type Figure = {
  /** Everything before the first digit, kept as is ("- ₹ ", "₹", "÷ "). */
  prefix: string;
  /** Everything after the last digit, kept as is. */
  suffix: string;
  value: number;
  decimals: number;
  /** Indian (1,00,000), western (100,000) or no grouping. */
  grouping: "indian" | "western" | "none";
};

/** Read a printed figure ("- ₹ 17,000", "₹3,200", "1,23,456.50", "20"). Null when there is no number. */
export function parseFigure(text: string): Figure | null {
  const m = text.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/);
  if (!m) return null;
  const [, prefix, num, suffix] = m;
  const [intPart, frac = ""] = num.split(".");
  const groups = intPart.split(",");
  let grouping: Figure["grouping"] = "none";
  if (groups.length > 1) {
    // 1,00,000: groups of two before the last three. 100,000 / 1,000,000: threes.
    const middle = groups.slice(1, -1);
    grouping = middle.some((g) => g.length === 2) ? "indian" : middle.length > 0 ? "western" : "indian";
  }
  const value = Number(intPart.replace(/,/g, "") + (frac ? `.${frac}` : ""));
  if (!Number.isFinite(value)) return null;
  return { prefix, suffix, value, decimals: frac.length, grouping };
}

function group(int: string, grouping: Figure["grouping"]): string {
  if (grouping === "none" || int.length <= 3) return int;
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const re = grouping === "indian" ? /\B(?=(\d{2})+(?!\d))/g : /\B(?=(\d{3})+(?!\d))/g;
  return `${rest.replace(re, ",")},${last3}`;
}

/** Print n the way `fig` was printed: same prefix, suffix, grouping and decimals. */
export function formatFigure(fig: Figure, n: number): string {
  const v = Math.max(0, Number.isFinite(n) ? n : 0);
  const fixed = v.toFixed(fig.decimals);
  const [int, frac] = fixed.split(".");
  return `${fig.prefix}${group(int, fig.grouping)}${frac ? `.${frac}` : ""}${fig.suffix}`;
}

/** The figure at eased progress k (0 to 1), rounded to the figure's own decimals. */
export function figureAt(fig: Figure, k: number): string {
  const t = Math.min(1, Math.max(0, k));
  const scale = 10 ** fig.decimals;
  return formatFigure(fig, Math.round(fig.value * t * scale) / scale);
}

/* ── rubber stamps ────────────────────────────────────────────── */

export const STAMP_FROM = { scale: 2.2, opacity: 0 } as const;
export const STAMP_EASE = "back.out(2)";

/**
 * When the i-th stamp in a row lands. `impact` is when it first touches
 * the paper (scale reaches 1 on back.out(2), about 37% through), and that is
 * when the paper-press ripple fires. The tilt alternates so the row does
 * not look machine-made.
 */
export function stampTiming(i: number) {
  const duration = 0.55;
  const delay = 0.12 + i * 0.22;
  return { delay, duration, impact: delay + duration * 0.37, tilt: i % 2 === 0 ? -9 : 7 };
}

/* ── receipts ─────────────────────────────────────────────────── */

export const RECEIPT_FROM = { clipPath: "inset(0 0 100% 0)", y: -18 } as const;
export const RECEIPT_TO = { clipPath: "inset(0 0 0% 0)", y: 0, ease: "power2.out", duration: 1.1 } as const;

/**
 * The receipt's tween where clip-path cannot be animated (no clip-path
 * inset() and no -webkit-clip-path: very old browsers): it slides and fades
 * in instead. GSAP adds the -webkit- prefix itself where only that exists.
 */
export const RECEIPT_FROM_NOCLIP = { opacity: 0, y: -18 } as const;
export const RECEIPT_TO_NOCLIP = { opacity: 1, y: 0, ease: "power2.out", duration: 0.9 } as const;
export function receiptTween(clipPath: boolean) {
  return clipPath
    ? { from: { ...RECEIPT_FROM }, to: { ...RECEIPT_TO, clearProps: "clipPath,transform" } }
    : { from: { ...RECEIPT_FROM_NOCLIP }, to: { ...RECEIPT_TO_NOCLIP, clearProps: "opacity,transform" } };
}

/** Is an element whose top is at `top` already on screen (so it keeps its final state)? */
export function startsInView(top: number, viewportHeight: number) {
  return top < viewportHeight * 0.92;
}
