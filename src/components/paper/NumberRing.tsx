import type { ReactNode } from "react";
import { MonthRing } from "./MonthRing";

/**
 * The month as a ring with one figure inside it: the app's mark, grown up
 * to hold the daily number. Solid black for the days gone, dots for the
 * days to come, and today's dot in the same black, cut out of the ring by
 * the paper colour (the geometry is MonthRing's, which is the icon's).
 *
 * The size comes from the `--ring` custom property on the wrapper (set by
 * the class that places it), so a phone and an iPad draw the same ring at
 * their own width. `draw` plays the ring in once: the solid arc inks in,
 * the dot lands. It is off under prefers-reduced-motion (the ring is simply
 * there), see .es-numring in paper.css.
 */
export function NumberRing({
  p,
  label,
  children,
  draw = false,
  className = "",
}: {
  /** Share of the month gone, 0..1. */
  p: number;
  /** Accessible name for the whole figure (the number and what it is). */
  label: string;
  /** What sits in the middle: the figure and its caption. Decoration for the label. */
  children: ReactNode;
  draw?: boolean;
  className?: string;
}) {
  return (
    <div role="img" aria-label={label} className={`es-numring${draw ? " es-numring-draw" : ""} ${className}`.trim()}>
      <MonthRing p={p} size={100} solidClass="es-numring-solid" dotClass="es-numring-dot" style={{ width: "100%", height: "auto" }} />
      <div className="es-numring-in" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}
