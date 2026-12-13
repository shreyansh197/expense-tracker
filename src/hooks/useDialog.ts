"use client";

import { useEffect, useRef } from "react";

/**
 * What a full-screen card owes the person once it says aria-modal: focus
 * moves into it, Escape closes it, the page behind stops scrolling, and
 * focus goes back where it was on close.
 */
export function useDialog<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
      back?.focus?.();
    };
  }, []);
  return ref;
}
