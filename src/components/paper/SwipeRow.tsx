"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SwipeRowProps {
  children: React.ReactNode;
  onRepeat: () => void;
  /** May reject; the strip comes back if it does. */
  onDelete: () => void | Promise<void>;
  /** Named in the actions' labels, so each row's buttons are distinguishable. */
  label: string;
  /** The paper the row sits on, so the tray does not show through it. */
  surface?: string;
  /**
   * The slip's own side padding, which the row grows back out through.
   *
   * A strip torn out of the middle of a card, with a margin of untouched
   * paper left either side of it, does not read as torn off anything — the
   * perforation has to run to the edge of the receipt. The row bleeds out
   * by this much and pads its content back in by the same, so the writing
   * stays where it was and only the paper gets wider.
   */
  bleed?: number;
  /** Peek the tray open and shut once, to show the row can be swiped.
   *  The caller decides when (once per person, on the first row). */
  hint?: boolean;
  onHinted?: () => void;
}

/** Each action is this wide; the tray is twice it. */
const ACTION_W = 68;
/** The row travels this fraction of the drag. Moving it the tray's full
 *  width pushed the entry's name clean off the left edge, so you could no
 *  longer see which row you had opened — the tray slides in over it and
 *  the row only drifts, which keeps the name readable. */
const ROW_DRIFT = 0.12;
const TRAY_W = ACTION_W * 2;
/** How long a finger rests on a row before its actions appear. */
const HOLD_MS = 500;
/** Past this fraction of the row, letting go deletes outright. */
const FULL_SWIPE = 0.45;
/** Horizontal travel before we decide this is a swipe and not a scroll. */
const SLOP = 10;
/** How much of the row is wound onto the roll by the time you reach the
 *  point of no return. Near enough to the distance your finger covers
 *  getting there, so the tear opens alongside the swipe rather than
 *  racing it or lagging behind it. */
const HELD = 0.3;
const ROLL_MIN = 6;
const ROLL_MAX = 26;
/** What it thickens to once the whole row is wound onto it. */
const ROLL_FAT = 40;
/** The roll runs the row and off the end, then the gap closes — in that
 *  order, or the list swallows the tear before you have seen it. */
const RUN_MS = 360;
const CLOSE_AT = 360;
const CLOSE_MS = 220;
const GONE_MS = 600;

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/**
 * A ledger row you can swipe, and tear off.
 *
 * Tapping a row opens it for editing, which made deleting a three-step
 * trip through the form and left no way to repeat anything. Dragging left
 * reveals Repeat and Delete; dragging on past them tears the row out of
 * the receipt, because deleting is the one people do often enough to want
 * the shortcut.
 *
 * Past the tray the gesture stops being a drawer and becomes paper. The
 * row tilts up toward you and starts rolling from its right end, the way
 * you roll a rug: the roll runs leftward ahead of your finger, flat paper
 * still on the desk to the left of it, bare desk behind. All of it
 * follows the finger, so backing off unrolls the row. Let go and the roll
 * runs the rest of the way and off the end, leaving the desk showing
 * until the list closes over it.
 *
 * The gesture only engages once horizontal travel beats vertical, so it
 * never fights the page scroll, and it stops propagation so it never
 * reaches the app shell's month-swipe either.
 *
 * The tray's buttons stay in the DOM and open the row when focused, so
 * neither action is mouse-only.
 */
export function SwipeRow({
  children,
  onRepeat,
  onDelete,
  label,
  surface = "var(--card)",
  bleed = 0,
  hint = false,
  onHinted,
}: SwipeRowProps) {
  const [dx, setDx] = useState(0);
  const [settling, setSettling] = useState(true);
  const [leaving, setLeaving] = useState(false);
  /** Dragged past the point of no return: letting go finishes the tear. */
  const [armed, setArmed] = useState(false);
  /** Let go short of it: the paper is still torn, and mending itself. */
  const [healing, setHealing] = useState(false);
  /** Set when tearing, so the gap can close after the strip comes away. */
  const [height, setHeight] = useState<number | null>(null);
  /** Measured at the start of the gesture; the tear is drawn against it. */
  const [w, setW] = useState(0);

  const start = useRef<{ x: number; y: number } | null>(null);
  const axis = useRef<"undecided" | "x" | "y">("undecided");
  const wrapRef = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const after = useCallback((ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  // The peek: the real tray, opened a little and closed again, so the hint
  // is the gesture itself rather than a caption describing it.
  const onHintedRef = useRef(onHinted);
  useEffect(() => {
    onHintedRef.current = onHinted;
  }, [onHinted]);
  useEffect(() => {
    if (!hint) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      onHintedRef.current?.();
      return;
    }
    const open = setTimeout(() => {
      setSettling(true);
      setDx(-ACTION_W * 1.1);
    }, 1100);
    const shut = setTimeout(() => {
      setDx(0);
      onHintedRef.current?.();
    }, 1100 + 850);
    return () => {
      clearTimeout(open);
      clearTimeout(shut);
    };
  }, [hint]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  /** How far the tear has run while you are still holding it, 0 to 1. */
  const torn = useCallback(
    (at: number, width: number) =>
      clamp01((Math.abs(at) - TRAY_W) / Math.max(1, width * FULL_SWIPE - TRAY_W)),
    [],
  );

  const close = useCallback(() => {
    setSettling(true);
    setArmed(false);
    setDx(0);
  }, []);

  // Touch and hold (or right-click) opens the same tray a swipe does, so
  // the actions are there for anyone who never thinks to swipe.
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  };
  const openTray = useCallback(() => {
    setSettling(true);
    setArmed(false);
    setDx(-TRAY_W);
  }, []);
  useEffect(() => cancelHold, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (leaving) return;
    held.current = false;
    cancelHold();
    if (e.pointerType !== "mouse") {
      hold.current = setTimeout(() => {
        if (axis.current !== "undecided" || !start.current) return;
        held.current = true;
        start.current = null;
        openTray();
        try {
          navigator.vibrate?.(8);
        } catch {
          /* no haptics here */
        }
      }, HOLD_MS);
    }
    start.current = { x: e.clientX, y: e.clientY };
    axis.current = "undecided";
    setW(wrapRef.current?.offsetWidth ?? 0);
    setSettling(false);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || leaving) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;

    if (axis.current === "undecided") {
      if (Math.abs(mx) < SLOP && Math.abs(my) < SLOP) return;
      cancelHold();
      // Vertical wins ties: scrolling the page must never be hijacked.
      axis.current = Math.abs(mx) > Math.abs(my) ? "x" : "y";
      if (axis.current === "x") {
        // Throws InvalidPointerId if the pointer is no longer active —
        // which happens with synthetic events, and occasionally for real
        // ones when the gesture is interrupted. Capture is an optimisation
        // here, not a requirement, so losing it is harmless.
        try {
          wrapRef.current?.setPointerCapture(e.pointerId);
        } catch {
          /* no capture; the move handler still tracks the drag */
        }
      }
    }
    if (axis.current !== "x") return;

    e.stopPropagation();
    setHealing(false);
    // Left only, with resistance once the tray is fully revealed: past
    // that point the drag is working against paper, not sliding a drawer.
    const raw = Math.min(0, mx + (dx === -TRAY_W ? -TRAY_W : 0));
    const next = raw < -TRAY_W ? -TRAY_W + (raw + TRAY_W) * 0.35 : raw;
    setDx(next);
    const width = wrapRef.current?.offsetWidth ?? 320;
    setW(width);
    setArmed(Math.abs(next) > width * FULL_SWIPE);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    cancelHold();
    const s = start.current;
    start.current = null;
    if (!s || axis.current !== "x" || leaving) return;
    e.stopPropagation();
    setSettling(true);

    const width = wrapRef.current?.offsetWidth ?? 320;
    if (Math.abs(dx) > width * FULL_SWIPE) {
      // Pin the current height first, so the gap can close behind the
      // strip instead of the list snapping shut under it.
      setHeight(wrapRef.current?.offsetHeight ?? null);
      setLeaving(true);
      after(CLOSE_AT, () => setHeight(0));
      after(GONE_MS, () => {
        // If the delete fails the parent says so, but the strip has
        // already collapsed to nothing — put it back rather than leave a
        // row that exists in the data and nowhere on screen.
        Promise.resolve(onDelete()).catch(() => {
          setLeaving(false);
          setArmed(false);
          setHealing(false);
          setHeight(null);
          setSettling(true);
          setDx(0);
        });
      });
      return;
    }
    // The torn edge has to mend on a transition, which means the strip has
    // to still be a torn strip for a moment after the drag has gone.
    if (torn(dx, width) > 0) {
      setHealing(true);
      after(RUN_MS, () => setHealing(false));
    }
    setArmed(false);
    setDx(Math.abs(dx) > TRAY_W / 2 ? -TRAY_W : 0);
  };

  const act = (fn: () => void) => () => {
    close();
    fn();
  };

  const p = torn(dx, w);
  const tearing = p > 0 || healing || leaving;
  // The paper comes up off the slip through the whole gesture, and keeps
  // rising once it starts to tear.
  const lift = clamp01(Math.abs(dx) / TRAY_W) * 0.45 + p * 0.55;
  const plate = `perspective(1100px) translateX(${(dx * ROW_DRIFT).toFixed(1)}px) rotateY(${(-4.5 * lift).toFixed(2)}deg) scaleX(${(1 - 0.028 * lift).toFixed(4)})`;
  const rolled = HELD * (leaving ? 1 : p);
  const rollW = ROLL_MIN + (ROLL_MAX - ROLL_MIN) * (leaving ? 1 : p);
  // The desk panel is a quarter wider than the row, so a translate of 80%
  // of itself is exactly the row's width: at 80% it sits clear off the
  // right, at 0 it covers the row, and past that it carries the roll off
  // the left without uncovering the right-hand end again.
  const deskX = (1 - rolled) * 80;

  return (
    <div
      ref={wrapRef}
      // The shell listens for touch events to change the month and this
      // reads pointer ones, so stopping propagation tells it nothing.
      // It has to be told the drag is spoken for.
      data-no-month-swipe=""
      style={{
        position: "relative",
        overflow: "hidden",
        touchAction: "pan-y",
        marginLeft: -bleed,
        marginRight: -bleed,
        ...(height !== null
          ? { height, transition: `height ${CLOSE_MS}ms cubic-bezier(.4,0,.2,1)` }
          : null),
        // Dragging across a row otherwise selects its text, and you finish
        // the gesture looking at a blue highlight.
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        cancelHold();
        close();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openTray();
      }}
      onClickCapture={(e) => {
        // The finger lifting after a hold is not a tap on the row.
        if (!held.current) return;
        held.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          justifyContent: "flex-end",
          // Once the paper starts coming up, the drawer is over: the
          // buttons back out the way they came rather than sitting there
          // while the row rolls off over the top of them.
          opacity: leaving ? 0 : 1 - clamp01(p * 3),
          transform: `translateX(${(Math.max(0, TRAY_W + dx) + p * TRAY_W * 0.55).toFixed(1)}px)`,
          transition: settling ? "transform .32s cubic-bezier(.22,1,.36,1), opacity .18s" : "opacity .18s",
          zIndex: 2,
          // Shut, the tray is parked off to the right but still spans the
          // row from its left edge plus the tray's width — so without this
          // it caught every tap on the right of the row (the name's end,
          // the amount), and only the first 136px opened the entry.
          pointerEvents: dx === 0 ? "none" : "auto",
        }}
      >
        <button
          type="button"
          className="es-btn"
          onClick={act(onRepeat)}
          onFocus={() => setDx(-TRAY_W)}
          onBlur={close}
          aria-label={`Log ${label} again today`}
          style={{
            width: ACTION_W,
            display: "grid",
            placeItems: "center",
            gap: 4,
            background: "var(--ink)",
            color: "var(--paper)",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          Repeat
        </button>
        <button
          type="button"
          className="es-btn"
          onClick={act(onDelete)}
          onFocus={() => setDx(-TRAY_W)}
          onBlur={close}
          aria-label={`Delete ${label}`}
          style={{
            width: ACTION_W,
            display: "grid",
            placeItems: "center",
            gap: 4,
            background: "var(--over)",
            // Paper, not white: on night paper the red is lighter and white
            // on it drops to 3:1.
            color: "var(--paper)",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </svg>
          Delete
        </button>
      </div>

      {/* A mask clips its own element's shadow away, and so does a clip
          path, so the lift has to be a filter on the wrapper: it applies
          to the already-torn result and follows the ragged silhouette. */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          filter:
            lift > 0.02
              ? `drop-shadow(0 ${(1 + 5 * lift).toFixed(1)}px ${(2 + 8 * lift).toFixed(1)}px rgba(22,21,15,${(0.04 + 0.2 * lift).toFixed(3)}))`
              : undefined,
          transition: `filter ${settling ? ".3s" : ".1s"}`,
        }}
      >
        <div
          style={{
            position: "relative",
            // The paper is pushed toward you before it is pulled sideways,
            // which is the order your hands do it in. The end that lifts
            // is the end that rolls, so the sheet pivots on its far left
            // and the right comes up at you.
            //
            // Perspective magnifies that raised end, which would push it
            // out past the row's own box — and the box has to clip, to
            // contain the tray. The scaleX takes back exactly what the
            // perspective adds, so the row keeps its width and only the
            // tilt shows.
            transformOrigin: "0% 50%",
            transform: plate,
            transition: settling && !leaving ? "transform .32s cubic-bezier(.22,1,.36,1)" : "none",
          }}
        >
          <div
            // No perforation of its own. Ahead of the roll the row is
            // still joined to the receipt, and the length behind it is
            // under the desk, so notches down the whole strip only ever
            // showed a tear where there was not one yet.
            style={{
              background: surface,
              paddingLeft: bleed,
              paddingRight: bleed,
              // Once the tray is open, a tap on the row should shut it rather
              // than open the edit form underneath.
              pointerEvents: dx !== 0 ? "none" : "auto",
            }}
          >
            {children}
          </div>
        </div>
      </div>

      {/* The desk, and the roll welded to its leading edge. Above the
          paper rather than behind it: it is not a hole cut in the row, it
          is the row being taken off what it was lying on, and the panel
          covering the paper is what takes it off. Outside the lift's
          filter too, because the desk does not lift — only the sheet
          does. */}
      {tearing && (
        <div
          className="es-desk"
          aria-hidden="true"
          style={{
            zIndex: 4,
            pointerEvents: "none",
            transform: `translateX(${deskX.toFixed(2)}%)`,
            transition: settling && !leaving ? "transform .32s cubic-bezier(.22,1,.36,1)" : "none",
            animation: leaving ? `es-tear-run ${RUN_MS}ms cubic-bezier(.45,0,.55,1) forwards` : undefined,
          }}
        >
          <span className="es-desk-crop">
            <span
              className="es-torn"
              style={{
                transform: `translateX(${(-deskX).toFixed(2)}%)`,
                transition: settling && !leaving ? "transform .32s cubic-bezier(.22,1,.36,1)" : "none",
                animation: leaving ? `es-torn-hold ${RUN_MS}ms cubic-bezier(.45,0,.55,1) forwards` : undefined,
              }}
            />
          </span>
          <span className="es-roll-lip" />
          <span
            className="es-roll-wrap"
            style={
              {
                width: rollW,
                "--roll-fat": `${ROLL_FAT}px`,
                transition: settling && !leaving ? "width .3s" : "none",
                animation: leaving ? `es-roll-fat ${RUN_MS}ms cubic-bezier(.45,0,.55,1) forwards` : undefined,
              } as React.CSSProperties
            }
          >
            <span className="es-roll" />
            <span className="es-roll-tail" />
          </span>
        </div>
      )}


      {dx !== 0 && !leaving && (
        <button
          type="button"
          aria-label="Close actions"
          onClick={close}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            // Stop short of the tray, or this catches the taps meant for
            // Repeat and Delete.
            right: TRAY_W,
            zIndex: 3,
            background: "transparent",
            border: "none",
            cursor: "default",
          }}
        />
      )}
    </div>
  );
}
