"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { LOGGED_EVENT, MORPH_CLOSE_MS } from "@/components/home/MorphExpenseForm";

interface HomeDockProps {
  /** Hidden while the Add form has morphed out of it. */
  morphingOrigin: string | null;
  onAdd: (el: HTMLElement) => void;
}

interface DockLink {
  href: string;
  label: string;
  icon: "today" | "month" | "work" | "you";
}

const BASE: DockLink[] = [
  { href: "/", label: "Today", icon: "today" },
  { href: "/analytics", label: "Month", icon: "month" },
];

const WORK: DockLink = { href: "/business", label: "Work", icon: "work" };
const YOU: DockLink = { href: "/settings", label: "You", icon: "you" };

/** Past this much sideways, and horizontal enough, a drag changes tab. */
const SWIPE = 44;
/** Past this much, it was a drag and not a tap. */
const SLOP = 8;
/** Scroll this far one way before the dock changes size — no flicker on a jiggle. */
const SCROLL_INTENT = 24;
/** The dock's own resize transition, so the mark can wait it out. */
const RESIZE_MS = 420;
/** How long the plus shows its tick after a save. */
const TICK_MS = 750;

/** Layout effects do not run on the server, and warn if you ask them to. */
const useMeasure = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Thin ink outlines, drawn to sit with the paper type rather than a UI kit. */
function DockIcon({ name }: { name: DockLink["icon"] }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "es-dock-icon",
  };
  switch (name) {
    case "today":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" />
        </svg>
      );
    case "month":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      );
    case "work":
      return (
        <svg {...common}>
          <rect x="3" y="7.5" width="18" height="12.5" rx="3" />
          <path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 13h18" />
        </svg>
      );
    case "you":
      return (
        <svg {...common}>
          <circle cx="12" cy="8.5" r="3.8" />
          <path d="M4.5 20.5c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
        </svg>
      );
  }
}

/**
 * Small while you read, full size the moment you head back.
 *
 * Listens in the capture phase so it hears whichever element is scrolling —
 * the page on most screens, a receipt list on Home. Horizontal strips (chip
 * rows, the tip cards) are ignored: they are not something being read down.
 * The rubber-band past either end on iOS is ignored too, or the bounce at
 * the bottom would throw the dock open again.
 */
function useCompactOnScroll(pathname: string): boolean {
  // Keyed to the route: a new screen always opens with the full dock.
  const [state, setState] = useState<{ path: string; compact: boolean }>({ path: pathname, compact: false });
  const pathRef = useRef(pathname);
  useMeasure(() => {
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const last = new WeakMap<object, number>();
    let travel = 0;
    let raf = 0;
    let pending: Element | null = null;

    const set = (compact: boolean) =>
      setState((s) => (s.path === pathRef.current && s.compact === compact ? s : { path: pathRef.current, compact }));

    const read = () => {
      raf = 0;
      const el = pending;
      pending = null;
      if (!el) return;
      const max = el.scrollHeight - el.clientHeight;
      if (max < 120) return; // not a vertical reader
      const y = el.scrollTop;
      if (y < 0 || y > max) return; // overscroll bounce
      const prev = last.get(el) ?? y;
      last.set(el, y);
      const dy = y - prev;
      if (y < 40 || y >= max - 4) {
        travel = 0;
        set(false);
        return;
      }
      if (dy === 0) return;
      travel = Math.sign(dy) === Math.sign(travel) ? travel + dy : dy;
      if (travel > SCROLL_INTENT) set(true);
      else if (travel < -SCROLL_INTENT) set(false);
    };

    const onScroll = (e: Event) => {
      const t = e.target;
      pending = t instanceof Element ? t : document.scrollingElement;
      if (!raf) raf = requestAnimationFrame(read);
    };

    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return state.path === pathname && state.compact;
}

/**
 * The dock. Its destinations and one button that is always there.
 *
 * Logging is the thing people open this app to do, so the plus sits in
 * the dock permanently rather than behind a menu — it is reachable the
 * instant the screen appears, from anywhere on it, Settings included. A
 * dock whose contents change per tab stops being a fixed object: you
 * have to look at it before reaching for it, and that costs more than
 * the pixels.
 *
 * It floats: sized to what it holds, never edge to edge, with clear paper
 * either side even on a 320px phone. While you scroll down through a
 * screen it tucks in to icons only; scroll back up, reach either end, or
 * change screen and it is full size again. The plus never shrinks below a
 * comfortable target and never gives up width to the tabs.
 *
 * You can drag across it to move between destinations, which is why it is
 * a bar and not a menu: a sideways drag means what it looks like it means.
 * The selection slides after you rather than cutting, which is the only
 * thing that tells you they are one strip and not separate buttons.
 */
export function HomeDock({ morphingOrigin, onAdd }: HomeDockProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { settings } = useSettings();
  const compact = useCompactOnScroll(pathname);

  // Work is a place, not a mode. The old screen made it a switch under
  // Appearance and then had to print a note saying a tab was now
  // visible — which is the app apologising for where the switch went.
  const links = useMemo(
    () => (settings.businessMode ? [...BASE, WORK, YOU] : [...BASE, YOU]),
    [settings.businessMode],
  );

  const navRef = useRef<HTMLElement>(null);
  const items = useRef<(HTMLAnchorElement | null)[]>([]);
  const [mark, setMark] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [tick, setTick] = useState(false);

  // Measured rather than worked out: the labels are words, so their
  // widths come from the font, and the font arrives after the markup.
  const place = useCallback(() => {
    const i = links.findIndex((l) => l.href === pathname);
    const el = i >= 0 ? items.current[i] : null;
    const nav = navRef.current;
    if (!el || !nav) {
      setMark(null);
      return;
    }
    const a = el.getBoundingClientRect();
    const b = nav.getBoundingClientRect();
    setMark({ x: a.left - b.left, w: a.width });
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
    if (!mark || ready) return;
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [mark, ready]);

  // While the dock itself is growing or shrinking the mark is re-measured
  // every frame; it must follow the tab exactly then, not chase it.
  const firstSize = useRef(true);
  useEffect(() => {
    if (firstSize.current) {
      firstSize.current = false;
      return;
    }
    const on = requestAnimationFrame(() => setResizing(true));
    const off = setTimeout(() => setResizing(false), RESIZE_MS + 40);
    return () => {
      cancelAnimationFrame(on);
      clearTimeout(off);
    };
  }, [compact]);

  // A new spend folds back into the plus; once it has landed, the plus
  // shows a tick for a moment. Confirmation without another toast.
  useEffect(() => {
    let land: ReturnType<typeof setTimeout> | undefined;
    let done: ReturnType<typeof setTimeout> | undefined;
    const onLogged = () => {
      clearTimeout(land);
      clearTimeout(done);
      land = setTimeout(() => {
        setTick(true);
        done = setTimeout(() => setTick(false), TICK_MS);
      }, MORPH_CLOSE_MS);
    };
    window.addEventListener(LOGGED_EVENT, onLogged);
    return () => {
      window.removeEventListener(LOGGED_EVENT, onLogged);
      clearTimeout(land);
      clearTimeout(done);
    };
  }, []);

  /**
   * Pointer events, not touch ones: the same handler then covers a
   * finger, a mouse and a pen, and the gesture can be tried on a desktop
   * instead of only on a phone.
   */
  const drag = useRef<{ x: number; y: number } | null>(null);
  /** Held past the gesture, so the tap at the end of a drag is dropped. */
  const moved = useRef(false);

  const buzz = () => {
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(8);
  };

  const step = (dir: 1 | -1) => {
    const i = links.findIndex((l) => l.href === pathname);
    const next = links[(i < 0 ? 0 : i) + dir];
    if (!next) return;
    buzz();
    router.push(next.href);
  };

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className="es-dock"
      data-compact={compact ? "yes" : "no"}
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
        // Sized to what it holds, centred, and never wider than the screen
        // less clear paper either side: it floats, it is not a tab bar.
        width: "auto",
        ["--n" as string]: links.length,
        touchAction: "pan-y",
      }}
    >
      {mark && (
        <span
          className="es-dock-mark"
          aria-hidden="true"
          data-ready={ready && !resizing ? "yes" : "no"}
          style={{ width: mark.w, transform: `translateX(${mark.x.toFixed(1)}px)` }}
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
            aria-label={l.label}
            className="es-press es-dock-tab"
            data-active={active ? "yes" : "no"}
            onClick={() => {
              if (!active) buzz();
            }}
          >
            <DockIcon name={l.icon} />
            <span className="es-dock-label" aria-hidden="true">
              {l.label}
            </span>
          </Link>
        );
      })}

      <button
        type="button"
        className="es-btn es-press es-dock-add"
        data-es-origin="ADD"
        data-tick={tick ? "yes" : "no"}
        aria-label="Log a spend"
        onClick={(e) => onAdd(e.currentTarget)}
        style={{ opacity: morphingOrigin === "ADD" ? 0 : 1 }}
      >
        <svg
          className="es-dock-plus"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        <svg
          className="es-dock-check"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
        </svg>
        {/* No mark on the plus. A dot here once said whether anything had
            been logged today, but it was a sign people had to be told the
            meaning of — on the one button everyone uses — and Home's own
            day dots already say it in a place built to. */}
      </button>
    </nav>
  );
}
