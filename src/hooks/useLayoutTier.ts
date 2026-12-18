"use client";

import { useSyncExternalStore } from "react";

/**
 * How much room the window gives, in the steps the iPad layouts are drawn
 * for. It goes by the window's width, not the device: an iPad in Split View
 * or Slide Over gets the phone app, and a phone never gets anything else.
 *
 *   phone  under 700pt   the phone app, as it is
 *   tablet 700 and up    one column, the dock at the bottom — every iPad
 *                        in portrait (a 13-inch one is 1024 wide, but its
 *                        desk layouts stretched to a tall, narrow window
 *                        read as empty columns), and 700–999 landscape
 *   desk   1000–1299     landscape: the dock stands at the left edge
 *   wide   1300 and up   landscape, as desk with room for a third zone
 *
 * The same numbers are the media queries in paper.css; change both together.
 */
export type LayoutTier = "phone" | "tablet" | "desk" | "wide";

export const TIER_MIN = { tablet: 700, desk: 1000, wide: 1300 } as const;

/** The desk layouts are for a window wider than it is tall. */
const LANDSCAPE = "(orientation: landscape)";

function read(): LayoutTier {
  if (typeof window === "undefined" || !window.matchMedia) return "phone";
  if (window.matchMedia(`(min-width: ${TIER_MIN.wide}px) and ${LANDSCAPE}`).matches) return "wide";
  if (window.matchMedia(`(min-width: ${TIER_MIN.desk}px) and ${LANDSCAPE}`).matches) return "desk";
  // A phone held sideways: wide enough for the rail, far too short for the tablet column.
  if (window.matchMedia(`(min-width: ${TIER_MIN.tablet}px) and (max-height: 520px) and ${LANDSCAPE}`).matches) return "desk";
  if (window.matchMedia(`(min-width: ${TIER_MIN.tablet}px)`).matches) return "tablet";
  return "phone";
}

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const lists = [...Object.values(TIER_MIN).map((w) => window.matchMedia(`(min-width: ${w}px)`)), window.matchMedia(LANDSCAPE), window.matchMedia("(max-height: 520px)")];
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

/** A short window: an iPad mini in landscape is 744pt tall, where the
 *  roomy calendar's full-size dots would push the month off the screen (and an
 *  11-inch one, 820–834pt tall, once a reminder slip sits above it). */
const SHORT = "(max-height: 860px)";
function readShort(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(SHORT).matches;
}
function subscribeShort(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const l = window.matchMedia(SHORT);
  l.addEventListener("change", onChange);
  return () => l.removeEventListener("change", onChange);
}
export function useShortWindow(): boolean {
  return useSyncExternalStore(subscribeShort, readShort, () => false);
}

/** A phone held sideways: landscape and no taller than 520pt. */
const SHORT_LAND = "(max-height: 520px) and (orientation: landscape)";
export function useShortLandscape(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const l = window.matchMedia(SHORT_LAND);
      l.addEventListener("change", onChange);
      return () => l.removeEventListener("change", onChange);
    },
    () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(SHORT_LAND).matches,
    () => false,
  );
}
