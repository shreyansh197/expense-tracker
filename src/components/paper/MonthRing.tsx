import { useId, type CSSProperties } from "react";

/**
 * The mark: the month as a ring.
 *
 * Solid for the days gone, dotted for the days to come, and a dot for
 * today — the app's two primitives (a DOT is a point in time, a RULE is a
 * quantity) made into one sign. Drawn from the real date wherever it can
 * be; the home-screen icon, which cannot change, is the same ring fixed
 * at about two-thirds.
 *
 * Geometry is in a 100-unit box so every size, the icon files included,
 * draws the same shape.
 */

export const RING = { cx: 50, cy: 50, r: 38, stroke: 10, dotR: 11 } as const;
/** The clear space round today's dot, as on the icon (its outline, half of 4.5 at r 26, scaled to r 38). */
export const RING_GAP = 3.3;

function point(deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [RING.cx + RING.r * Math.cos(a), RING.cy + RING.r * Math.sin(a)];
}

export interface RingPaths {
  /** Days gone: from the top, clockwise. Empty when nothing has gone. */
  solid: string;
  /** Days to come, drawn as dots. Empty when the month is complete. */
  rest: string;
  /** Where today sits on the ring. */
  dot: [number, number];
}

/** p: share of the month gone, 0..1. */
export function ringPaths(p: number): RingPaths {
  const f = (n: number) => n.toFixed(2);
  const top = `${f(RING.cx)} ${f(RING.cy - RING.r)}`;
  if (p <= 0) {
    // A whole ring of dots: two half arcs, since one arc can't close on itself.
    return {
      solid: "",
      rest: `M${top} A${RING.r} ${RING.r} 0 1 1 ${f(RING.cx)} ${f(RING.cy + RING.r)} A${RING.r} ${RING.r} 0 1 1 ${top}`,
      dot: [RING.cx, RING.cy - RING.r],
    };
  }
  if (p >= 1) {
    return {
      solid: `M${top} A${RING.r} ${RING.r} 0 1 1 ${f(RING.cx)} ${f(RING.cy + RING.r)} A${RING.r} ${RING.r} 0 1 1 ${top}`,
      rest: "",
      dot: [RING.cx, RING.cy - RING.r],
    };
  }
  const ang = 360 * Math.min(0.985, Math.max(0.015, p));
  const [x, y] = point(ang);
  return {
    solid: `M${top} A${RING.r} ${RING.r} 0 ${ang > 180 ? 1 : 0} 1 ${f(x)} ${f(y)}`,
    rest: `M${f(x)} ${f(y)} A${RING.r} ${RING.r} 0 ${360 - ang > 180 ? 1 : 0} 1 ${top}`,
    dot: [x, y],
  };
}

/** Today's share of its month: day 9 of 31 → 9/31. */
export function monthProgress(now = new Date()): { p: number; day: number; days: number } {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const day = now.getDate();
  return { p: day / days, day, days };
}

export function MonthRing({
  p,
  size,
  today = true,
  label,
  className,
  style,
  solidClass,
  dotClass,
}: {
  p: number;
  size: number;
  /** Draw the dot for today (only a month in progress has one). */
  today?: boolean;
  /** Accessible name; omit for decoration. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  solidClass?: string;
  dotClass?: string;
}) {
  const { solid, rest, dot } = ringPaths(p);
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const };
  // Today's dot sits in a clear gap cut out of the ring, as on the app icon.
  // The gap is a mask, not a paper-coloured outline: an outline shows as a
  // dark disc wherever the paper behind it is not exactly --paper (grain,
  // cards, the dock), which the icon never has.
  const cut = `es-ring-cut-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const hasDot = today && p > 0 && p < 1;
  const masked = hasDot ? `url(#${cut})` : undefined;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} style={{ display: "block", overflow: "visible", ...style }} {...a11y}>
      {hasDot && (
        <defs>
          <mask id={cut} maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
            <rect x="-20" y="-20" width="140" height="140" fill="#fff" />
            <circle cx={dot[0]} cy={dot[1]} r={RING.dotR + RING_GAP} fill="#000" />
          </mask>
        </defs>
      )}
      <g mask={masked}>
        {rest && (
          <path d={rest} fill="none" stroke="var(--ink-4)" strokeWidth={5.5} strokeLinecap="round" strokeDasharray="0.01 10.5" />
        )}
        {solid && (
          <path className={solidClass} d={solid} fill="none" stroke="var(--ink)" strokeWidth={RING.stroke} strokeLinecap="round" pathLength={1} />
        )}
      </g>
      {hasDot && (
        <circle
          className={dotClass}
          cx={dot[0]}
          cy={dot[1]}
          r={RING.dotR}
          fill="var(--ink)"
          style={{ transformOrigin: `${dot[0]}px ${dot[1]}px` }}
        />
      )}
    </svg>
  );
}
