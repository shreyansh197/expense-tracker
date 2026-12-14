"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Fold } from "@/components/paper/Fold";
import { FEATURES } from "@/lib/features";
import "./story.css";

/**
 * What the app does, shown rather than told: seven short scenes that play
 * one after another, the way a story does — a line of words each, and the
 * feature itself acted out on paper above it.
 *
 * Not a video file. Scenes drawn by the app are a few kilobytes instead of
 * megabytes, stay sharp on every screen, follow dark mode, and can't go
 * out of date when a screen changes.
 *
 * Tap the right side for the next one, the left for the one before; press
 * and hold to stop it; the pause button and the arrow keys do the same for
 * anyone not tapping. With reduced motion it does not play by itself.
 */

/** Seconds on each scene: long enough for its motion to finish and the line to be read. */
const SECONDS = [4.4, 4.8, 4.2, 4.4, 4.4, 4.2, 4.8];

export function FeatureStory({ onEnd, onScene }: { onEnd?: () => void; onScene?: (index: number) => void }) {
  const [at, setAt] = useState(0);
  /** Bumped to replay the same scene from the start. */
  const [round, setRound] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [ended, setEnded] = useState(false);
  const [still] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasHold = useRef(false);
  const count = FEATURES.length;

  const go = useCallback(
    (to: number) => {
      if (to < 0) to = 0;
      if (to >= count) {
        setEnded(true);
        onEnd?.();
        return;
      }
      setEnded(false);
      setAt(to);
      setRound((r) => r + 1);
      onScene?.(to);
    },
    [count, onEnd, onScene],
  );

  // Stops while the app is in the background, so nobody comes back to the last scene.
  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(at + 1);
      else if (e.key === "ArrowLeft") go(at - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, go]);

  const stopped = paused || held || hidden || ended;

  const down = () => {
    wasHold.current = false;
    holdTimer.current = setTimeout(() => {
      wasHold.current = true;
      setHeld(true);
    }, 220);
  };
  const up = (side: "back" | "next") => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    setHeld(false);
    if (wasHold.current) return;
    if (ended && side === "next") {
      go(0);
      return;
    }
    go(side === "next" ? at + 1 : at - 1);
  };
  const cancel = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    setHeld(false);
  };

  const f = FEATURES[at];
  return (
    <section className={`es-st${stopped ? " es-st-stopped" : ""}`} aria-roledescription="carousel" aria-label="What ExpenStream does">
      <div className="es-st-top">
        <div className="es-st-bars" aria-hidden="true">
          {FEATURES.map((x, i) => (
            <span key={x.key} className="es-st-bar">
              <span
                key={i === at ? `run-${round}` : "still"}
                className={i < at || (ended && i === at) ? "es-st-fill es-st-full" : i === at && !still ? "es-st-fill es-st-run" : i === at && still ? "es-st-fill es-st-full" : "es-st-fill"}
                style={{ ["--dur" as string]: `${SECONDS[i]}s` } as CSSProperties}
                onAnimationEnd={i === at ? () => go(at + 1) : undefined}
              />
            </span>
          ))}
        </div>
        {!still && (
        <button
          type="button"
          className="es-btn es-st-pause"
          onClick={() => (ended ? go(0) : setPaused((p) => !p))}
          aria-label={ended ? "Play again" : paused ? "Play" : "Pause"}
        >
          {ended ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          ) : paused ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 4l14 8-14 8z" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
            </svg>
          )}
        </button>
        )}
      </div>

      <div className="es-st-stage">
        <div key={`${at}-${round}`} className="es-st-scene" aria-hidden="true">
          <Scene index={at} />
        </div>
        {/* Two halves to tap: back on the left third, on everywhere else. */}
        <button
          type="button"
          className="es-btn es-st-tap es-st-tap-back"
          aria-label="Previous"
          disabled={at === 0 && !ended}
          onPointerDown={down}
          onPointerUp={() => up("back")}
          onPointerLeave={cancel}
          onContextMenu={(e) => e.preventDefault()}
        />
        <button
          type="button"
          className="es-btn es-st-tap es-st-tap-next"
          aria-label={ended ? "Play again" : "Next"}
          onPointerDown={down}
          onPointerUp={() => up("next")}
          onPointerLeave={cancel}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>

      <div key={`cap-${at}`} className="es-st-cap" aria-live="polite">
        {/* The title is written in pencil above (PencilTitle); here it is
            only for screen readers, so the scene is announced as one. */}
        <p className="es-sr-only">{f.title}.</p>
        <p className="es-st-line">{f.short}</p>
      </div>
    </section>
  );
}

/**
 * The heading over the story, written out in pencil each time the scene
 * changes: graphite, by hand, left to right, with the pencil riding the
 * edge of what has been written so far. One line always — the size is
 * worked out from the length, so nothing below it moves between scenes.
 *
 * The wipe is a strip of the page's own paper sliding off the words, so it
 * is a transform, not a repaint.
 */
export function PencilTitle({ text }: { text: string }) {
  const write = Math.min(1.3, Math.max(0.6, text.length * 0.05));
  return (
    <span className="es-pencil-wrap" aria-hidden="true">
      <span
        key={text}
        className="es-pencil"
        style={{ ["--chars" as string]: String(text.length), ["--write" as string]: `${write}s` } as CSSProperties}
      >
        {text}
        <span className="es-pencil-cover">
          <svg className="es-pencil-tip" viewBox="0 0 28 28" aria-hidden="true">
            <path d="M9 17 L20 6 L24 10 L13 21 Z" fill="var(--pencil-body)" stroke="var(--pencil)" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M20 6 L22 4 L26 8 L24 10 Z" fill="var(--over)" stroke="var(--pencil)" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M3 25 L9 17 L13 21 Z" fill="var(--pencil-wood)" stroke="var(--pencil)" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M3 25 L5.4 21.8 L6.6 23 Z" fill="var(--pencil)" />
          </svg>
        </span>
      </span>
    </span>
  );
}

function Scene({ index }: { index: number }) {
  switch (FEATURES[index].key) {
    case "number":
      return <NumberScene />;
    case "ask":
      return <AskScene />;
    case "wish":
      return <WishScene />;
    case "hadchose":
      return <SplitScene />;
    case "import":
      return <ImportScene />;
    case "card":
      return <CardScene />;
    case "year":
      return <YearScene />;
  }
}

/** A delay, in seconds, for one piece of a scene. */
const d = (s: number): CSSProperties => ({ ["--d" as string]: `${s}s` }) as CSSProperties;

function NumberScene() {
  return (
    <div className="es-st-pad">
      <p className="es-st-mono es-st-in" style={d(0.1)}>
        COMES IN · ₹55,000
      </p>
      <div className="es-st-num-bar es-st-in" style={d(0.25)}>
        <span className="es-st-num-spoken" />
        <span className="es-st-num-days">
          {Array.from({ length: 18 }, (_, i) => (
            <i key={i} style={d(1.15 + i * 0.035)} />
          ))}
        </span>
      </div>
      <p className="es-st-mono es-st-in" style={{ ...d(0.75), display: "flex", justifyContent: "space-between" }}>
        <span>YOURS</span>
        <span>SPOKEN FOR</span>
      </p>
      <p className="es-st-big es-st-rise" style={d(1.9)}>
        <span>₹</span>1,340
      </p>
      <p className="es-st-sub es-st-in" style={d(2.2)}>
        a day, for the next 18 days
      </p>
    </div>
  );
}

function AskScene() {
  return (
    <div className="es-st-ask">
      <div className="es-st-ask-form es-st-pop" style={d(0.05)}>
        <span className="es-st-ask-cat">Shopping</span>
        <span className="es-st-ask-amt">
          ₹
          {["2", ",", "5", "0", "0"].map((c, i) => (
            <span key={i} className="es-st-key" style={d(0.35 + i * 0.16)}>
              {c}
            </span>
          ))}
        </span>
        <span className="es-st-ask-btn es-st-press" style={d(1.3)}>
          Should I? →
        </span>
      </div>
      <div className="es-st-ask-ticket es-st-slide-up" style={d(1.65)}>
        <Fold kind="crane" size={68} popper delay={1.9} />
        <span className="es-slam" style={{ color: "var(--ok)", ["--slam-delay" as string]: "2.25s" } as CSSProperties}>
          GO AHEAD
        </span>
        <span className="es-st-sub" style={{ marginTop: 4 }}>
          Today can hold this.
        </span>
      </div>
    </div>
  );
}

function WishScene() {
  const wants: [string, string, string, string][] = [
    ["Headphones", "₹4,999", "READY", "var(--ok)"],
    ["A trip to Goa", "₹18,000", "60% PUT BY", "var(--edge)"],
    ["New phone", "₹32,000", "WAIT 5 DAYS", "var(--ink-3)"],
  ];
  return (
    <div className="es-st-pad es-st-wish">
      {wants.map(([name, price, when, ink], i) => (
        <div key={name} className="es-st-tag es-st-swing" style={d(0.15 + i * 0.35)}>
          <span className="es-st-tag-hole" />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="es-st-tag-name">{name}</span>
            <span className="es-st-mono">{price}</span>
          </span>
          <span className="es-slam" style={{ color: ink, ["--slam-delay" as string]: `${1.45 + i * 0.3}s`, ["--slam-tilt" as string]: `${[-7, 5, -4][i]}deg` } as CSSProperties}>
            {when}
          </span>
        </div>
      ))}
    </div>
  );
}

function SplitScene() {
  // Where each slip starts (all in one jumbled row) and where it lands.
  const slips: [string, string, boolean][] = [
    ["Rent", "#6b5a3e", true],
    ["Eat out", "#8a6d00", false],
    ["Groceries", "#2f7d5b", true],
    ["Shopping", "#b0306a", false],
    ["Bills", "#2b55c9", true],
    ["Movies", "#7a3fb0", false],
  ];
  let had = 0;
  let chose = 0;
  return (
    <div className="es-st-split">
      <p className="es-st-mono es-st-split-label es-st-in" style={{ ...d(1.55), top: "12cqh" }}>
        HAD TO · ₹21,400
      </p>
      <p className="es-st-mono es-st-split-label es-st-in" style={{ ...d(1.7), top: "56cqh" }}>
        CHOSE TO · ₹6,824
      </p>
      {slips.map(([name, color, isHad], i) => {
        const col = isHad ? had++ : chose++;
        const style = {
          ...d(0.9 + i * 0.07),
          background: color,
          ["--x0" as string]: `${6 + (i % 3) * 31}cqw`,
          ["--y0" as string]: `${33 + Math.floor(i / 3) * 16}cqh`,
          ["--x1" as string]: `${6 + col * 31}cqw`,
          ["--y1" as string]: isHad ? "22cqh" : "66cqh",
        } as CSSProperties;
        return (
          <span key={name} className="es-st-slip" style={style}>
            {name}
          </span>
        );
      })}
    </div>
  );
}

function ImportScene() {
  const rows: [string, string, boolean][] = [
    ["SWIGGY", "349.00", false],
    ["UBER", "212.40", false],
    ["DMART", "609.77", true],
    ["NETFLIX", "149.00", false],
  ];
  return (
    <div className="es-st-import">
      <div className="es-st-csv es-st-slide-down" style={d(0.1)}>
        <span className="es-st-mono es-st-csv-head">statement.csv</span>
        {rows.map(([m, a]) => (
          <span key={m} className="es-st-mono es-st-csv-row">
            12/11,{m},{a}
          </span>
        ))}
      </div>
      <div className="es-st-receipt">
        {rows.map(([m, a, dup], i) => (
          <div key={m} className={`es-st-print${dup ? " es-st-dup" : ""}`} style={d(1.0 + i * 0.28)}>
            <span>{m.charAt(0) + m.slice(1).toLowerCase()}</span>
            <span className="es-st-mono">₹{a}</span>
            {dup && (
              <span className="es-slam" style={{ color: "var(--ink-3)", ["--slam-delay" as string]: "2.3s", ["--slam-tilt" as string]: "-4deg" } as CSSProperties}>
                ALREADY LOGGED
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function CardScene() {
  return (
    <div className="es-st-cardwrap">
      <div className="es-st-card es-st-flip" style={d(0.15)}>
        <p className="es-st-mono">NOVEMBER · CLOSED</p>
        <p className="es-st-big" style={{ fontSize: "clamp(34px, 11cqw, 52px)", margin: "6px 0 0" }}>
          <span>₹</span>41,206
        </p>
        <p className="es-st-sub" style={{ margin: 0 }}>
          of ₹55,000 — ₹13,794 to spare
        </p>
        <div className="es-st-card-bar">
          <span className="es-st-grow" style={{ ...d(1.1), width: "75%" }} />
        </div>
        <p className="es-st-sub es-st-in" style={{ ...d(1.6), margin: 0 }}>
          The 2nd week cost most.
        </p>
        <span className="es-st-card-fold">
          <Fold kind="plane" size={54} delay={1.8} />
        </span>
      </div>
      <span className="es-st-share es-st-pop" style={d(2.4)}>
        Share as an image
      </span>
    </div>
  );
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function YearScene() {
  return (
    <div className="es-st-year">
      <div className="es-st-year-pad">
        <span className="es-st-ring" />
        <div className="es-st-year-last es-st-in" style={d(3.0)}>
          <Fold kind="balloon" size={70} popper delay={3.0} />
          <span className="es-st-mono">2026, ON PAPER</span>
        </div>
        {MONTHS.map((m, i) => (
          <div key={m} className="es-st-sheet" style={{ ...d(0.45 + i * 0.2), zIndex: 20 - i }}>
            <span className="es-st-mono">{m}</span>
            <span className="es-st-sheet-n">{["₹38k", "₹41k", "₹36k", "₹44k", "₹39k", "₹47k", "₹40k", "₹42k", "₹37k", "₹52k", "₹41k", "₹34k"][i]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

