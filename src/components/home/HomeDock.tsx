"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useAuth } from "@/components/providers/AuthProvider";
import { LOGGED_EVENT, MORPH_CLOSE_MS } from "@/components/home/MorphExpenseForm";
import { MonthBadge } from "@/components/home/MonthBadge";
import { useStandingDock } from "@/hooks/useLayoutTier";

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
/** Scroll distance that takes the dock from full size to tucked in. */
const SCRUB_RANGE = 72;
/** Quiet time after the last scroll before a half-way dock settles. */
const SETTLE_AFTER_MS = 140;
/** After a change of page, scroll events are the router's jump to the top. */
const ROUTE_QUIET_MS = 400;
/** Pulling down this far at the top of a page opens a tucked-in dock. */
const PULL_OPEN = 28;
/** How long the plus shows its tick after a save. */
const TICK_MS = 750;

/** Thin ink outlines, drawn to sit with the paper type rather than a UI kit. */
function DockIcon({ name }: { name: DockLink["icon"] }) {
  const common = {
    width: 22,
    height: 22,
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
          <circle className="es-ic-core" cx="12" cy="12" r="4" />
          <path className="es-ic-rays" d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" />
        </svg>
      );
    case "month":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
          <path className="es-ic-leaf" d="M3.5 10h17" />
          <path className="es-ic-rings" d="M8 3v4M16 3v4" />
        </svg>
      );
    case "work":
      return (
        <svg {...common}>
          <rect className="es-ic-case" x="3" y="7.5" width="18" height="12.5" rx="3" />
          <path className="es-ic-handle" d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5" />
          <path className="es-ic-case" d="M3 13h18" />
        </svg>
      );
    case "you":
      return (
        <svg {...common}>
          <circle className="es-ic-head" cx="12" cy="8.5" r="3.8" />
          <path d="M4.5 20.5c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
        </svg>
      );
  }
}

/**
 * Follows your finger, the way Instagram's bar does.
 *
 * Scrolling drives a single progress value, 0 = full size, 1 = tucked in,
 * one-for-one with the distance scrolled: SCRUB_RANGE px down takes it all
 * the way in, the same distance back up brings it all the way out. It is
 * written straight to a CSS variable on the dock — no React render per
 * frame — and every size in the dock is computed from it in CSS.
 *
 * When you let go part-way it settles in the direction you were last
 * moving, with a short transition; while your finger is still down it
 * stays exactly where you left it.
 *
 * The dock outlives the screens, so its size carries across a change of
 * page: tucked in on Month stays tucked in on You. Only your own scroll
 * moves it — never the jump to the top a new page makes, never iOS's
 * rubber-band past either end, never the browser's toolbar sliding in or
 * out at the bottom (which changes the scroll range, and with it the
 * position, without you touching anything). Scrolling back up opens it;
 * so does pulling down at the top, which also works on a page too short
 * to scroll.
 *
 * Listens in the capture phase so it hears whichever element scrolls — the
 * page on most screens, a receipt list on Home. Horizontal strips, the add
 * form and the dock itself are ignored.
 */
function useScrubOnScroll(navRef: React.RefObject<HTMLElement | null>, pathname: string) {
  const progress = useRef(0);
  /** Scroll events after a route change are the router's, not yours. */
  const quietUntil = useRef(0);

  const apply = useCallback(
    (p: number, motion: "scrub" | "settle") => {
      const nav = navRef.current;
      progress.current = p;
      if (!nav) return;
      nav.dataset.motion = motion;
      nav.style.setProperty("--p", p.toFixed(4));
    },
    [navRef],
  );

  useEffect(() => {
    quietUntil.current = performance.now() + ROUTE_QUIET_MS;
  }, [pathname]);

  // A scroll that ends fully tucked (or fully open) leaves the dock in
  // "scrub", where the selection follows the finger with no transition —
  // so the next change of page made it jump instead of slide. Before the
  // paint that moves it, put the dock back to easing. Same frame as the
  // new --i, so the slide uses it.
  useIsoLayoutEffect(() => {
    const nav = navRef.current;
    if (nav) nav.dataset.motion = "settle";
  }, [pathname, navRef]);

  useEffect(() => {
    const seen = new WeakMap<object, { y: number; max: number }>();
    let dir = 0;
    let raf = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let pending: Element | null = null;

    // While a finger is on the glass the dock stays exactly where the
    // finger put it, even if it pauses half-way; it settles on release
    // (or once momentum scrolling stops).
    let touching = false;
    let pullFrom: number | null = null;
    const settle = () => {
      if (touching) return;
      const p = progress.current;
      if (p > 0 && p < 1) apply(dir > 0 ? 1 : 0, "settle");
    };
    const onFingerDown = (e: TouchEvent) => {
      touching = true;
      clearTimeout(idle);
      const top = (document.scrollingElement?.scrollTop ?? 0) <= 0;
      pullFrom = top && e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const onFingerMove = (e: TouchEvent) => {
      if (pullFrom === null || progress.current === 0) return;
      if ((document.scrollingElement?.scrollTop ?? 0) > 0) {
        pullFrom = null;
        return;
      }
      if (e.touches[0].clientY - pullFrom > PULL_OPEN) {
        pullFrom = null;
        apply(0, "settle");
      }
    };
    const onFingerUp = () => {
      touching = false;
      pullFrom = null;
      clearTimeout(idle);
      idle = setTimeout(settle, SETTLE_AFTER_MS);
    };

    const read = () => {
      raf = 0;
      const el = pending;
      pending = null;
      if (!el) return;
      const max = el.scrollHeight - el.clientHeight;
      const y = el.scrollTop;
      const before = seen.get(el);
      if (y >= 0 && y <= max) seen.set(el, { y, max });
      if (max < 120) return; // not a vertical reader
      if (performance.now() < quietUntil.current) return; // the router, not you
      if (!before) return; // first sight of this scroller
      if (y < 0 || y > max) return; // rubber-band past either end
      // The range itself moved — a toolbar appeared or vanished, content
      // grew. The position may have shifted with it; you didn't scroll.
      if (Math.abs(max - before.max) > 1) return;
      const dy = y - before.y;
      if (dy === 0) return;
      if (y <= 0) {
        apply(0, "settle");
        return;
      }
      dir = Math.sign(dy);
      const next = Math.min(1, Math.max(0, progress.current + dy / SCRUB_RANGE));
      if (next !== progress.current) apply(next, "scrub");
      clearTimeout(idle);
      idle = setTimeout(settle, SETTLE_AFTER_MS);
    };

    const onScroll = (e: Event) => {
      const t = e.target;
      const el = t instanceof Element ? t : document.scrollingElement;
      if (!el || (t instanceof Element && t.closest('[role="dialog"], .es-dock'))) return;
      pending = el;
      if (!raf) raf = requestAnimationFrame(read);
    };

    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("touchstart", onFingerDown, { passive: true });
    document.addEventListener("touchmove", onFingerMove, { passive: true });
    document.addEventListener("touchend", onFingerUp, { passive: true });
    document.addEventListener("touchcancel", onFingerUp, { passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("touchstart", onFingerDown);
      document.removeEventListener("touchmove", onFingerMove);
      document.removeEventListener("touchend", onFingerUp);
      document.removeEventListener("touchcancel", onFingerUp);
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(idle);
    };
  }, [apply]);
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
 * either side even on a 320px phone. As you scroll down through a screen
 * it tucks in to icons only, in step with your finger; scroll back up,
 * reach the top, or change screen and it opens out again. The plus never shrinks below a
 * comfortable target and never gives up width to the tabs.
 *
 * You can drag across it to move between destinations, which is why it is
 * a bar and not a menu: a sideways drag means what it looks like it means.
 * The selection slides after you rather than cutting, which is the only
 * thing that tells you they are one strip and not separate buttons.
 */
function DockBar({ morphingOrigin, onAdd }: HomeDockProps) {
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
  const now = new Date();
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(false);
  useScrubOnScroll(navRef, pathname);

  // Every tab is the same width, so the mark's place is arithmetic in CSS
  // (index × tab width) and follows the tabs exactly while the dock
  // resizes — nothing to measure, nothing to chase.
  const activeIndex = links.findIndex((l) => l.href === pathname || (l.href === "/settings" && pathname.startsWith("/settings/")));

  // The tab you just chose plays its one small move (paper.css, "icons
  // that answer"). Never on the first page you land on — nothing was
  // chosen — and never again for a tab you are already on.
  const [chosen, setChosen] = useState<string | null>(null);
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (pathname === firstPath.current && chosen === null) return;
    setChosen(pathname);
  }, [pathname, chosen]);

  // The first placement is silent; everything after it slides.
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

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
    // Carries the paper tokens: the dock lives above the screens, outside
    // any .es-home, so it brings its own.
    <div className="es-dock-host">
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
        // Sized to what it holds, centred, and never wider than the screen
        // less clear paper either side: it floats, it is not a tab bar.
        width: "auto",
        ["--n" as string]: links.length,
        ["--i" as string]: Math.max(0, activeIndex),
        touchAction: "pan-y",
      }}
    >
      {activeIndex >= 0 && (
        <span key={pathname} className="es-dock-mark" aria-hidden="true" data-ready={ready ? "yes" : "no"} />
      )}

      {/* The mark, at the head of the dock when it stands at the left
          edge of an iPad. On a phone the ring is in Today's header. */}
      <span className="es-dock-ring">
        <MonthBadge month={now.getMonth() + 1} year={now.getFullYear()} today={now.getDate()} daysInMonth={new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()} size={34} />
      </span>

      {links.map((l) => {
        const active = pathname === l.href || (l.href === "/settings" && pathname.startsWith("/settings/"));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            aria-label={l.label}
            className="es-press es-dock-tab"
            data-active={active ? "yes" : "no"}
            data-chosen={active && chosen === l.href ? "yes" : "no"}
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
          width="28"
          height="28"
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
          width="28"
          height="28"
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
    </div>
  );
}

// ── One dock for the whole app ──────────────────────────────────────

/** The screens that show the dock. Sub-pages (a single setting, a ledger) don't. */
export const DOCK_ROUTES = ["/", "/analytics", "/business", "/settings"] as const;
/** Pages outside /settings that open in You's split view on an iPad. */
const SPLIT_ROUTES: readonly string[] = ["/wishlist", "/year"];

interface DockHost {
  id: number;
  morphingOrigin: string | null;
  onAdd: (el: HTMLElement) => void;
}

const DockContext = createContext<{
  host: DockHost | null;
  setHost: (fn: (cur: DockHost | null) => DockHost | null) => void;
} | null>(null);

/** Layout effects do not run on the server, and warn if you ask them to. */
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Mounted once, above every screen, in the root providers — so the dock is
 * built once and stays put while you move between pages, the way a phone's
 * own tab bar does. Before this each screen drew its own copy, which meant
 * a fresh dock (and a reset size) on every change of page.
 */
export function DockProvider({ children }: { children: React.ReactNode }) {
  const [host, setHostState] = useState<DockHost | null>(null);
  const setHost = useCallback((fn: (cur: DockHost | null) => DockHost | null) => setHostState(fn), []);
  const value = useMemo(() => ({ host, setHost }), [host, setHost]);
  const pathname = usePathname();
  const { isAuthenticated } = useAuth();
  // On an iPad the dock stands beside a setting too — and beside the
  // Wishlist and the year, which open in the same split view: the You list
  // stays on the left, and leaving is a tap on the dock.
  const standing = useStandingDock();
  const show =
    isAuthenticated &&
    ((DOCK_ROUTES as readonly string[]).includes(pathname) ||
      (standing && (pathname.startsWith("/settings/") || SPLIT_ROUTES.includes(pathname))));
  // What the plus opens belongs to the screen on show; until that screen
  // has said, a tap does nothing rather than opening the last one's form.
  const onAdd = useCallback((el: HTMLElement) => host?.onAdd(el), [host]);
  return (
    <DockContext.Provider value={value}>
      {children}
      {show && <DockBar morphingOrigin={host?.morphingOrigin ?? null} onAdd={onAdd} />}
    </DockContext.Provider>
  );
}

let nextHostId = 1;

/**
 * What a screen puts where the dock is: it tells the one shared dock what
 * the plus opens on this screen, and draws nothing itself. Outside a
 * DockProvider (a test, a storybook) it draws the dock directly.
 */
export function HomeDock({ morphingOrigin, onAdd }: HomeDockProps) {
  const ctx = useContext(DockContext);
  const [id] = useState(() => nextHostId++);
  const onAddRef = useRef(onAdd);
  useIsoLayoutEffect(() => {
    onAddRef.current = onAdd;
  }, [onAdd]);

  const setHost = ctx?.setHost;
  useIsoLayoutEffect(() => {
    if (!setHost) return;
    setHost(() => ({ id, morphingOrigin, onAdd: (el) => onAddRef.current(el) }));
  }, [setHost, id, morphingOrigin]);
  useIsoLayoutEffect(() => {
    if (!setHost) return;
    return () => setHost((cur) => (cur?.id === id ? null : cur));
  }, [setHost, id]);

  if (!ctx) return <DockBar morphingOrigin={morphingOrigin} onAdd={onAdd} />;
  return null;
}
