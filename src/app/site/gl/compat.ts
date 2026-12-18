/**
 * Browser and device differences for the landing page's effects, as small
 * pure helpers (no three, no GSAP, nothing that runs on import). PaperGL.tsx
 * imports this statically, so it must stay tiny. Unit-tested in
 * src/__tests__/landingGl.contract.test.ts.
 *
 * What each one is for:
 *   scheduleIdle      Safari (and old Firefox) have no requestIdleCallback:
 *                     fall back to a short setTimeout, and cancel the right one.
 *   glSupport         which WebGL the browser offers. three.js (r163+) draws
 *                     only on WebGL2, so a WebGL1-only browser (Safari 14,
 *                     some old Android) gets the CSS paper and the HTML
 *                     phones, and three.js is never even downloaded.
 *   significantResize iOS and Android fire "resize" while scrolling, as the
 *                     address bar shows and hides. That changes only the
 *                     height, by under ~120px: the canvas is not rebuilt.
 *   paperLite         the cheaper paper shader (touch devices, slow frames).
 */

type IdleWin = {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
  setTimeout: (cb: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
};

/** Run cb when the browser is idle (or after `fallbackMs` where there is no idle callback). Returns a cancel. */
export function scheduleIdle(win: IdleWin, cb: () => void, timeout = 1200, fallbackMs = 120): () => void {
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback(cb, { timeout });
    return () => win.cancelIdleCallback?.(id);
  }
  const id = win.setTimeout(cb, fallbackMs);
  return () => win.clearTimeout(id);
}

export type GlSupport = "webgl2" | "webgl1" | "none";

/** Which WebGL a canvas can get. Never throws (some browsers throw on getContext with GPU blocklists). */
export function glSupport(doc: { createElement: (tag: "canvas") => { getContext: (id: string) => unknown } }): GlSupport {
  try {
    const c = doc.createElement("canvas");
    if (c.getContext("webgl2")) return "webgl2";
    if (c.getContext("webgl") || c.getContext("experimental-webgl")) return "webgl1";
  } catch {
    /* a blocked GPU */
  }
  return "none";
}

/** three.js draws only on WebGL2: anything else keeps the CSS paper and the HTML phones. */
export const canUseThree = (s: GlSupport) => s === "webgl2";

/** Height-only changes under this (px) are the mobile address bar, not a real resize. */
export const TOOLBAR_SLACK = 120;

/** Should the canvas be rebuilt for this viewport change? */
export function significantResize(prev: { w: number; h: number }, next: { w: number; h: number }, finePointer: boolean): boolean {
  if (prev.w !== next.w) return true;
  if (finePointer) return prev.h !== next.h;
  return Math.abs(next.h - prev.h) >= TOOLBAR_SLACK;
}

/** A cheaper paper on touch devices (phones and iPads: many pixels, mobile GPUs) and once frames run slow. */
export const paperLite = (finePointer: boolean, slow: boolean) => slow || !finePointer;

/** Frames are "slow" when the gap between drawn frames keeps going past this (ms), about 25 fps. */
export const SLOW_FRAME_MS = 40;
