"use client";

import { useEffect, useMemo, useState } from "react";

interface HeroOdometerProps {
  /** The number to show. Formatted with grouping, then split into reels. */
  value: number;
  symbol: string;
  /** The line under the number, e.g. "a day, for the next 23 days". */
  caption: string;
  /** Tapping flips between the daily and the monthly figure. */
  onFlip: () => void;
  flipLabel: string;
  locale?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const REEL = 64; // one digit's height, in px — must match the CSS below

/**
 * The number that greets you.
 *
 * Each digit is a column of 0–9 behind a one-digit window. On mount every
 * reel sits at 0 and then rolls to its real digit, left to right — the
 * number assembles itself rather than appearing. After that, any change to
 * `value` rolls only the digits that actually changed, so logging ₹200 nudges
 * the last three reels and leaves the rest alone.
 */
export function HeroOdometer({
  value,
  symbol,
  caption,
  onFlip,
  flipLabel,
  locale = "en-IN",
}: HeroOdometerProps) {
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setRolled(true), 220);
    return () => clearTimeout(t);
  }, []);

  const negative = value < 0;
  const text = useMemo(
    () => Math.abs(Math.round(value)).toLocaleString(locale),
    [value, locale],
  );

  // Before the roll, every reel shows 0 — the "00,000" resting state.
  const shown = rolled ? text : text.replace(/\d/g, "0");

  return (
    <button
      type="button"
      className="es-btn es-press"
      onClick={onFlip}
      style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}
    >
      {/* What a screen reader announces: the real figure (never the rolling
          reels, which would read as ten digits each), the caption, then what a
          tap does. An aria-label here would replace all of it with the action
          alone, so the app's main number would never be read out. */}
      <span className="es-sr-only">
        {`${negative ? "minus " : ""}${symbol}${text} ${caption}. ${flipLabel}`}
      </span>
      <span
        aria-hidden="true"
        style={{
          display: "flex",
          alignItems: "flex-start",
          color: negative ? "var(--over)" : "var(--ink)",
          transition: "color .4s",
        }}
      >
        <span
          className="es-display"
          style={{ fontSize: 28, fontWeight: 700, margin: "6px 3px 0 0" }}
        >
          {negative ? "−" : ""}
          {symbol}
        </span>

        {shown.split("").map((ch, i) =>
          /\d/.test(ch) ? (
            <span
              key={i}
              className="es-display es-num"
              style={{
                display: "inline-block",
                height: REEL,
                overflow: "hidden",
                fontSize: REEL,
                lineHeight: `${REEL}px`,
                letterSpacing: "-2px",
              }}
            >
              <span
                style={{
                  display: "flex",
                  flexDirection: "column",
                  transform: `translateY(${-REEL * Number(ch)}px)`,
                  transition: "transform .9s cubic-bezier(.2,1.25,.35,1)",
                  transitionDelay: `${(i * 0.06).toFixed(2)}s`,
                }}
              >
                {DIGITS.map((d) => (
                  <span key={d} style={{ height: REEL }}>
                    {d}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span
              key={i}
              className="es-display"
              style={{ fontSize: REEL, lineHeight: `${REEL}px`, letterSpacing: "-2px" }}
            >
              {ch}
            </span>
          ),
        )}
      </span>

      <span aria-hidden="true" style={{ fontSize: 16, fontWeight: 500, color: "var(--ink-2)" }}>
        {caption}
      </span>
    </button>
  );
}
