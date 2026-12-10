"use client";

import { useSyncExternalStore } from "react";

/**
 * How much room the window gives, in the steps the iPad layouts are drawn
 * for. It goes by the window's width, not the device: an iPad in Split View
 * or Slide Over gets the phone app, and a phone never gets anything else.
 *
 *   phone  under 700pt   the phone app, as it is
 *   tablet 700–999       one wider column, the dock still at the bottom
 *   desk   1000–1299     the dock stands at the left edge, two zones
 *   wide   1300 and up   as desk, with room for a third zone
 *
 * The same numbers are the media queries in paper.css; change both together.
 */
export type LayoutTier = "phone" | "tablet" | "desk" | "wide";

export const TIER_MIN = { tablet: 700, desk: 1000, wide: 1300 } as const;

function read(): LayoutTier {
  if (typeof window === "undefined" || !window.matchMedia) return "phone";
  if (window.matchMedia(`(min-width: ${TIER_MIN.wide}px)`).matches) return "wide";
  if (window.matchMedia(`(min-width: ${TIER_MIN.desk}px)`).matches) return "desk";
  if (window.matchMedia(`(min-width: ${TIER_MIN.tablet}px)`).matches) return "tablet";
  return "phone";
}

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const lists = Object.values(TIER_MIN).map((w) => window.matchMedia(`(min-width: ${w}px)`));
  for (const l of lists) l.addEventListener("change", onChange);
  return () => {
    for (const l of lists) l.removeEventListener("change", onChange);
  };
}

/** The server always draws the phone; the client corrects it on hydration. */
export function useLayoutTier(): LayoutTier {
  return useSyncExternalStore(subscribe, read, () => "phone");
}

/** True from the standing-dock width up. */
export function useStandingDock(): boolean {
  const t = useLayoutTier();
  return t === "desk" || t === "wide";
}
