"use client";

import { useEffect, useState } from "react";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * A number drawn as rolling digit wheels, the way the app shows the daily
 * figure. Each column is a strip of 0–9 that slides to its digit; on first
 * paint every column rolls up from 0 with a left-to-right stagger, and when
 * the value changes afterwards only the digits that moved roll to their new
 * place. Decorative, so it's hidden from screen readers — the real figure
 * is written in text beside it by the caller.
 *
 * Positions are keyed by place in the string, so the value must keep a
 * steady number of digits while it animates (the daily number does: it
 * stays in the thousands across a few small logs).
 */
export function Odometer({
  value,
  symbol,
  size = 76,
  locale = "en-IN",
}: {
  value: number;
  /** Drawn at ~0.42× the digit size, sitting on the baseline. */
  symbol?: string;
  /** Digit size in px. */
  size: number;
  /** Digit grouping, from the currency (en-IN groups lakhs, en-US does not). */
  locale?: string;
}) {
  const text = Math.max(0, Math.round(value)).toLocaleString(locale);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <span
      aria-hidden="true"
      className="es-display"
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        fontSize: size,
        lineHeight: 1,
        letterSpacing: "-0.04em",
        fontVariantNumeric: "tabular-nums",
        fontWeight: 600,
      }}
    >
      {symbol && (
        <span style={{ fontSize: "0.42em", marginRight: "0.06em", letterSpacing: 0 }}>{symbol}</span>
      )}
      {[...text].map((ch, i) =>
        ch === "," ? (
          <span key={i} style={{ width: "0.24em", textAlign: "center" }}>
            ,
          </span>
        ) : (
          <Col key={i} digit={ready ? Number(ch) : 0} delay={i * 0.04} />
        ),
      )}
    </span>
  );
}

function Col({ digit, delay }: { digit: number; delay: number }) {
  return (
    <span style={{ height: "1em", overflow: "hidden", display: "inline-block" }}>
      <span
        style={{
          display: "block",
          transform: `translateY(-${digit}em)`,
          transition: `transform 0.7s cubic-bezier(0.22, 1, 0.36, 1) ${delay}s`,
        }}
      >
        {DIGITS.map((n) => (
          <span key={n} style={{ display: "block", height: "1em", textAlign: "center" }}>
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}
