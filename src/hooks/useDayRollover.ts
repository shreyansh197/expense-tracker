"use client";

import { useEffect } from "react";
import { useUIStore } from "@/stores/uiStore";

/**
 * Keeps "today" (and, on the 1st, the month) current while the app stays open.
 * A PWA lives in memory for days: without this the daily figure keeps showing
 * yesterday's. Checks on wake-up (visibility, focus, pageshow) and arms a
 * timer for the next local midnight.
 */
export function useDayRollover() {
  useEffect(() => {
    const roll = () => useUIStore.getState().rollDay();
    const onVisible = () => {
      if (document.visibilityState === "visible") roll();
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const n = new Date();
      const next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => {
        roll();
        arm();
      }, Math.max(1000, next.getTime() - n.getTime()));
    };
    roll();
    arm();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", roll);
    window.addEventListener("pageshow", roll);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", roll);
      window.removeEventListener("pageshow", roll);
    };
  }, []);
}
