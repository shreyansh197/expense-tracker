"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";

interface HomeDockProps {
  /** Hidden while the Add form has morphed out of it. */
  morphingOrigin: string | null;
  onAdd: (el: HTMLElement) => void;
  /**
   * Whether anything has been written down today. The plus carries a ring
   * when nothing has, filled once something is — which is the same
   * grammar as the day bubbles on Home, where solid means it happened.
   */
  loggedToday?: boolean;
}

interface DockLink {
  href: string;
  label: string;
}

const BASE: DockLink[] = [
  { href: "/", label: "Today" },
  { href: "/analytics", label: "Month" },
];

const WORK: DockLink = { href: "/business", label: "Work" };
const YOU: DockLink = { href: "/settings", label: "You" };

/** The side padding on a tab, which the rule stops short of. */
const TAB_PAD = 13;

/** Past this much sideways, and horizontal enough, a drag changes tab. */
const SWIPE = 44;
/** Past this much, it was a drag and not a tap. */
const SLOP = 8;

/** Layout effects do not run on the server, and warn if you ask them to. */
const useMeasure = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The dock. Three destinations and one button that is always there.
 *
 * Logging is the thing people open this app to do, so the plus sits in
 * the dock permanently rather than behind a menu — it is reachable the
 * instant the screen appears, from anywhere on it, Settings included. A
 * dock whose contents change per tab stops being a fixed object: you
 * have to look at it before reaching for it, and that costs more than
 * the pixels. Logging is driven by remembering, not by which screen
 * someone happens to be on.
 *
 * You can drag across it to move between them, which is the whole reason
 * it is a bar and not a menu: the destinations are in a row, so a
 * sideways drag means what it looks like it means. The selection slides
 * after you rather than cutting, which is the only thing that tells you
 * they are one strip and not three buttons.
 */
export function HomeDock({ morphingOrigin, onAdd, loggedToday = true }: HomeDockProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { settings } = useSettings();

  // Work is a place, not a mode. The old screen made it a switch under
  // Appearance and then had to print a note saying a tab was now
  // visible — which is the app apologising for where the switch went.
  const links = useMemo(
    () => (settings.businessMode ? [...BASE, WORK, YOU] : [...BASE, YOU]),
    [settings.businessMode],
  );

  const navRef = useRef<HTMLElement>(null);
  const items = useRef<(HTMLAnchorElement | null)[]>([]);
  const [rule, setRule] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false);

  // Measured rather than worked out: the labels are words, so their
  // widths come from the font, and the font arrives after the markup.
  const place = useCallback(() => {
    const i = links.findIndex((l) => l.href === pathname);
    const el = i >= 0 ? items.current[i] : null;
    const nav = navRef.current;
    if (!el || !nav) {
      setRule(null);
      return;
    }
    const a = el.getBoundingClientRect();
    const b = nav.getBoundingClientRect();
    // Under the word, not around it: the rule stops where the label does.
    setRule({ x: a.left - b.left + TAB_PAD, w: Math.max(0, a.width - TAB_PAD * 2) });
  }, [pathname, links]);

  useMeasure(() => {
    place();
  }, [place]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    for (const el of items.current) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [place]);

  // The first placement is silent; everything after it slides.
  useEffect(() => {
    if (!rule || ready) return;
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [rule, ready]);

  /**
   * Pointer events, not touch ones: the same handler then covers a
   * finger, a mouse and a pen, and the gesture can be tried on a desktop
   * instead of only on a phone. Touch-only was the first version and it
   * did nothing at all under a cursor.
   */
  const drag = useRef<{ x: number; y: number } | null>(null);
  /** Held past the gesture, so the tap at the end of a drag is dropped. */
  const moved = useRef(false);

  const step = (dir: 1 | -1) => {
    const i = links.findIndex((l) => l.href === pathname);
    const next = links[(i < 0 ? 0 : i) + dir];
    if (!next) return;
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(8);
    router.push(next.href);
  };

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className="es-dock"
      // The shell reads a sideways drag across the page as a change of
      // month. This one is the dock's.
      data-no-month-swipe=""
      onPointerDown={(e) => {
        moved.current = false;
        drag.current = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (Math.abs(e.clientX - d.x) > SLOP) moved.current = true;
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      // A drag that ends over a link still fires a click on some
      // browsers, and landing on Month because you swiped to it is one
      // navigation too many.
      onClickCapture={(e) => {
        if (!moved.current) return;
        moved.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        position: "fixed",
        left: "50%",
        transform: "translateX(-50%)",
        // Sized to what it holds. Dropping "Add spend" to a plus left the
        // bar a hundred pixels wider than its contents, and a floating
        // pill with a hole in the middle reads as a fault. Its width now
        // changes once — the day Work is switched on — and never per
        // screen, which was the thing worth protecting.
        width: "auto",
        maxWidth: "calc(100% - 28px)",
        bottom: `calc(16px + env(safe-area-inset-bottom, 0px))`,
        height: 56,
        borderRadius: 19,
        padding: 5,
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        gap: 2,
        zIndex: 30,
        touchAction: "pan-y",
      }}
    >
      {rule && (
        <span
          className="es-dock-rule"
          aria-hidden="true"
          data-ready={ready ? "yes" : "no"}
          style={{ width: rule.w, transform: `translateX(${rule.x.toFixed(1)}px)` }}
        />
      )}

      {links.map((l, i) => {
        const active = pathname === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            ref={(el: HTMLAnchorElement | null) => {
              items.current[i] = el;
            }}
            aria-current={active ? "page" : undefined}
            className="es-press"
            style={{
              position: "relative",
              zIndex: 1,
              height: 46,
              // Fixed either way: a selected tab that grows moves the
              // one beside it, and the rule chases a target that is
              // still moving.
              padding: `0 ${TAB_PAD}px`,
              borderRadius: 13,
              display: "grid",
              placeItems: "center",
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
              color: active ? "var(--on-dock)" : "var(--dock-dim)",
              transition: "color .28s",
            }}
          >
            {l.label}
          </Link>
        );
      })}

      <button
        type="button"
        className="es-btn es-press"
        data-es-origin="ADD"
        aria-label="Add spend"
        onClick={(e) => onAdd(e.currentTarget)}
        style={{
          position: "relative",
          zIndex: 1,
          marginLeft: 10,
          width: 46,
          height: 46,
          borderRadius: 13,
          background: "var(--on-dock)",
          color: "var(--dock-pill-ink)",
          display: "grid",
          placeItems: "center",
          opacity: morphingOrigin === "ADD" ? 0 : 1,
        }}
      >
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        {/* Solid once something has been written down today, a ring until
            then. Nothing is said out loud; the evening nudge finally has
            somewhere to live that is not a notification.

            Inside the button, top right, as the canvas drew it. It was
            briefly hung off the outside corner because at 8x zoom the ring
            looked like it could read as a degree sign — but it does not at
            the size a thumb sees, and outside the button it needed a 2px
            cut-out ring to survive the dark dock, which made it a badge
            rather than a mark. */}
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            width: 7,
            height: 7,
            borderRadius: 4,
            background: loggedToday ? "var(--dock)" : "transparent",
            boxShadow: loggedToday ? "none" : "inset 0 0 0 1.5px var(--dock)",
          }}
        />
      </button>
    </nav>
  );
}
