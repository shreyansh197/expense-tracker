"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useUIStore } from "@/stores/uiStore";
import { getMonthName } from "@/lib/utils";
import { duration } from "@/lib/motion/tokens";

const HINT_KEY = "expenstream-month-hint-seen";

/** Wrap a callback in the View Transitions API when supported */
function withViewTransition(fn: () => void) {
  if (typeof document !== "undefined" && "startViewTransition" in document) {
    (document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(fn);
  } else {
    fn();
  }
}

export function MonthSwitcher() {
  const { currentMonth, currentYear, nextMonth, prevMonth } = useUIStore();
  const [display, setDisplay] = useState({ month: currentMonth, year: currentYear });
  const [dir, setDir] = useState<"left" | "right" | null>(null);
  const [showHint, setShowHint] = useState(false);
  const prevRef = useRef({ month: currentMonth, year: currentYear });

  useEffect(() => {
    const prev = prevRef.current;
    if (prev.month === currentMonth && prev.year === currentYear) return;
    const prevTotal = prev.year * 12 + prev.month;
    const curTotal = currentYear * 12 + currentMonth;
    setDir(curTotal > prevTotal ? "left" : "right");
    prevRef.current = { month: currentMonth, year: currentYear };
    // Dismiss hint on first month navigation
    if (showHint) {
      setShowHint(false);
      try { localStorage.setItem(HINT_KEY, "1"); } catch {}
    }
    const frame = requestAnimationFrame(() => {
      setDisplay({ month: currentMonth, year: currentYear });
      setTimeout(() => setDir(null), 300);
    });
    return () => cancelAnimationFrame(frame);
  }, [currentMonth, currentYear, showHint]);

  // Show hint after a short delay for first-time users
  useEffect(() => {
    try {
      if (localStorage.getItem(HINT_KEY)) return;
    } catch { return; }
    const t = setTimeout(() => setShowHint(true), 2000);
    return () => clearTimeout(t);
  }, []);

  const handlePrev = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(30);
    withViewTransition(prevMonth);
  }, [prevMonth]);

  const handleNext = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(30);
    withViewTransition(nextMonth);
  }, [nextMonth]);

  const dismissHint = useCallback(() => {
    setShowHint(false);
    try { localStorage.setItem(HINT_KEY, "1"); } catch {}
  }, []);

  const now = new Date();
  const isCurrentYear = display.year === now.getFullYear();
  const monthName = getMonthName(display.month);
  // Another year: short month keeps "Sep 2025" on one line next to the page actions.
  const shortLabel = isCurrentYear ? monthName.slice(0, 3) : `${monthName.slice(0, 3)} ${display.year}`;
  const label = isCurrentYear ? monthName : shortLabel;
  const fullLabel = isCurrentYear ? monthName : `${monthName} ${display.year}`;

  return (
    <div className="relative flex min-w-0 items-center">
      <h2
        key={label}
        aria-live="polite"
        aria-atomic="true"
        aria-label={fullLabel}
        className="font-display truncate text-[1.375rem] font-semibold leading-none"
        style={{
          color: "var(--text-primary)",
          letterSpacing: "-0.03em",
          animation: dir ? `month-slide-${dir} ${duration.normal}s var(--ease-out) both` : undefined,
          viewTransitionName: "month-label",
        }}
      >
        {/* Under 360px the short month keeps the title whole beside the page actions */}
        <span className="min-[360px]:hidden">{shortLabel}</span>
        <span className="hidden min-[360px]:inline">{label}</span>
      </h2>
      <div className="ml-2 flex shrink-0 items-center">
        <button
          onClick={handlePrev}
          className="-mx-1.5 flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)] active:bg-[var(--surface-hover)]"
          style={{ color: "var(--text-tertiary)" }}
          aria-label="Previous month"
        >
          <ChevronLeft size={20} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <button
          onClick={handleNext}
          className="-mx-1.5 flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)] active:bg-[var(--surface-hover)]"
          style={{ color: "var(--text-tertiary)" }}
          aria-label="Next month"
        >
          <ChevronRight size={20} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
      {/* First-time hint */}
      {showHint && (
        <button
          onClick={dismissHint}
          className="absolute left-0 top-full z-[5] mt-1 fade-in whitespace-nowrap rounded-ui-full px-3 py-1.5 text-xs"
          style={{ color: "var(--text-secondary)", background: "var(--surface-secondary)", border: "1px solid var(--border)" }}
        >
          Tap the arrows or swipe to change month
        </button>
      )}
    </div>
  );
}
