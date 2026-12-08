"use client";

import type React from "react";

/**
 * What the month looks like before its data arrives.
 *
 * Changing month re-runs the IndexedDB query, and the hook behind it
 * resets to an empty array while that is in flight. Rendering the empty
 * state from that gap makes the app assert "nothing logged in December"
 * about a month it has not read yet — which is both wrong and alarming.
 *
 * This holds the page's shape instead. It is deliberately plain: a local
 * query usually resolves within a frame or two, so anything with
 * personality would flicker.
 */
/* Not `sr-only`: that is a Tailwind utility, and this design system should
   not reach outside itself for something this small. Without Tailwind
   loaded the word "Loading" simply rendered on the page. */
const OFFSCREEN: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

export function MonthSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="es-pad" style={{ marginTop: 20, position: "relative" }}>
      {/* Outside the aria-hidden wrapper below, or no one would hear it. */}
      <span role="status" style={OFFSCREEN}>
        Loading this month
      </span>
      <div aria-hidden="true">
      <div className="es-pulse" style={{ height: 56, borderRadius: 14, background: "var(--rule-2)" }} />
      <div className="es-pulse" style={{ height: 14, width: "62%", borderRadius: 7, background: "var(--rule-2)", marginTop: 16 }} />

      <div style={{ marginTop: 30 }}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ padding: "14px 0", borderBottom: "1px dashed var(--rule-2)" }}>
            <div
              className="es-pulse"
              style={{
                height: 13,
                width: `${52 - i * 7}%`,
                borderRadius: 7,
                background: "var(--rule-2)",
                animationDelay: `${(i * 0.09).toFixed(2)}s`,
              }}
            />
            <div
              className="es-pulse"
              style={{
                height: 3,
                width: `${78 - i * 16}%`,
                borderRadius: 2,
                background: "var(--rule-2)",
                marginTop: 11,
                animationDelay: `${(i * 0.09).toFixed(2)}s`,
              }}
            />
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
