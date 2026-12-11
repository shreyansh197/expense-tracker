"use client";

import { useEffect } from "react";

/** The size iOS gives body text when Text Size is left alone. */
const BODY_PT = 17;
/** Past this the tighter rows start to wrap; larger settings stop here. */
const MAX_SCALE = 1.2;

/**
 * Follows the Text Size chosen in iOS Settings.
 *
 * On iPhone and iPad, `font: -apple-system-body` resolves to the size the
 * person picked (17pt by default). This measures it once and, if they
 * asked for larger text, grows the app's text by the same proportion
 * using text-size-adjust — which scales text and leaves the layout's
 * boxes alone. Smaller-than-default settings are left at the design
 * size, and on browsers without the system font nothing changes.
 */
export function SystemTextSize() {
  useEffect(() => {
    const apply = () => {
      const probe = document.createElement("span");
      probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden;pointer-events:none";
      probe.textContent = "M";
      document.body.appendChild(probe);
      const px = Number.parseFloat(getComputedStyle(probe).fontSize);
      const real = probe.style.font !== "";
      probe.remove();
      const root = document.documentElement.style;
      if (!real || !Number.isFinite(px) || px <= BODY_PT + 0.5) {
        root.removeProperty("-webkit-text-size-adjust");
        root.removeProperty("text-size-adjust");
        return;
      }
      const pct = `${Math.round(Math.min(MAX_SCALE, px / BODY_PT) * 100)}%`;
      root.setProperty("-webkit-text-size-adjust", pct);
      root.setProperty("text-size-adjust", pct);
    };
    apply();
    // The setting can change while the app is in the background.
    const onShow = () => document.visibilityState === "visible" && apply();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  return null;
}
