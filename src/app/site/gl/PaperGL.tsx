"use client";

import { useEffect } from "react";
import { canUseThree, glSupport, scheduleIdle } from "./compat";

/**
 * The landing page's second client island. It renders nothing. After the
 * page has loaded and the browser is idle, it fetches three.js and GSAP as
 * separate chunks (dynamic import(), never in the first load) and starts:
 *
 *   paperScene.ts  the fixed WebGL paper behind the page (WebGL2 only)
 *   phoneScene.ts  the 3D phone in the hero and in "How it works"
 *   fx.ts          all motion: GSAP + ScrollTrigger
 *
 * Fallbacks, each of which leaves the page exactly as the server rendered it:
 *   - no script: none of this runs;
 *   - no WebGL, or a failed context: no canvas, the CSS paper, the HTML
 *     phones. The DOM effects (fx.ts) still run;
 *   - WebGL1 only (Safari 14, old Android; three.js needs WebGL2): the same,
 *     and three.js is not even downloaded (compat.ts glSupport);
 *   - no requestIdleCallback (Safari): a short timeout instead (scheduleIdle);
 *   - prefers-reduced-motion: the paper is one still frame with a fixed
 *     light, the HTML phones stay, and nothing moves (ink is drawn in full);
 *   - ?fx=0 in the address: nothing at all (for review and support);
 *   - ?fx=dom: the DOM effects without any WebGL.
 *
 * Turning it off for good: remove <PaperGL /> from page.tsx.
 */
export function PaperGL() {
  useEffect(() => {
    const mode = new URLSearchParams(window.location.search).get("fx");
    if (mode === "0") return;
    let cancelled = false;
    let stop = () => {};
    let cancelIdle = () => {};

    const go = async () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // three.js draws only on WebGL2: anything less keeps the CSS paper and the HTML phones.
      const wantGl = mode !== "dom" && canUseThree(glSupport(document));
      const [paperMod, phoneMod, fxMod] = await Promise.all([
        wantGl ? import("./paperScene").catch(() => null) : null,
        wantGl && !reduced ? import("./phoneScene").catch(() => null) : null,
        import("./fx").catch(() => null),
      ]);
      if (cancelled) return;
      const paper = paperMod ? safe(() => paperMod.startPaperScene(document, { reduced })) : null;
      let fx: import("./fx").FxApi | null = null;
      const phone = phoneMod
        ? safe(() =>
            phoneMod.startPhoneScene(document, {
              onFirstFrame: (canvas, hero) => (fx ? fx.revealPhone(canvas, hero) : document.documentElement.classList.add("es-site-gl3d")),
            }),
          )
        : null;
      fx = fxMod ? safe(() => fxMod.startFx(document, { reduced, paper, phone })) : null;
      stop = () => {
        fx?.stop();
        phone?.dispose();
        paper?.dispose();
      };
    };

    // requestIdleCallback where there is one (not in Safari): scheduleIdle falls back to a timeout.
    const kick = () => {
      cancelIdle = scheduleIdle(window, () => void go(), 1200);
    };
    if (document.readyState === "complete") kick();
    else window.addEventListener("load", kick, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("load", kick);
      cancelIdle();
      stop();
    };
  }, []);
  return null;
}

/** A failing effect must never take the page down with it. */
function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}
