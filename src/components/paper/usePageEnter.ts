"use client";

import { useState } from "react";

const BACK_KEY = "es-nav-back";

/**
 * Pages slide in from the right when you go deeper and from the left when
 * you come back, so the motion says which way you went. Going back is
 * flagged by the back links (markBack) and by the browser's own back
 * button (popstate); the page that mounts next reads the flag once.
 */
export function markBack() {
  try {
    sessionStorage.setItem(BACK_KEY, "1");
  } catch {
    /* no storage: it slides in from the right, which is still fine */
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", markBack);
}

export function usePageEnter(): "es-page-in" | "es-page-back" {
  const [cls] = useState<"es-page-in" | "es-page-back">(() => {
    if (typeof window === "undefined") return "es-page-in";
    try {
      const back = sessionStorage.getItem(BACK_KEY) === "1";
      sessionStorage.removeItem(BACK_KEY);
      return back ? "es-page-back" : "es-page-in";
    } catch {
      return "es-page-in";
    }
  });
  return cls;
}
