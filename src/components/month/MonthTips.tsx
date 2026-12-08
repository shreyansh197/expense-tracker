"use client";

import { useRef, useState } from "react";
import type { Tip, TipMark } from "@/lib/monthTips";

interface MonthTipsProps {
  tips: Tip[];
}

/**
 * What the month is telling you, as cards you swipe.
 *
 * A stacked list of advice reads as a report and gets skipped. One card at
 * a time, swiped, is a thing you actually flick through — and it keeps the
 * page short no matter how much there is to say. Each card carries at most
 * one small drawing, because a sentence plus a picture lands where a
 * paragraph does not.
 */
export function MonthTips({ tips }: MonthTipsProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  if (tips.length === 0) return null;

  const onScroll = () => {
    const el = railRef.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    if (!card) return;
    setAt(Math.round(el.scrollLeft / (card.offsetWidth + 10)));
  };

  return (
    <section aria-label="Tips" style={{ marginTop: 26 }}>
      <div
        ref={railRef}
        onScroll={onScroll}
        className="es-scroll"
        style={{
          display: "flex",
          gap: 10,
          overflowX: "auto",
          padding: "0 24px 2px",
          scrollSnapType: "x mandatory",
          // Without this the first card snaps flush to the container's
          // border edge and the 24px gutter disappears on load.
          scrollPaddingLeft: 24,
        }}
      >
        {tips.map((tip, i) => (
          <article
            key={tip.id}
            style={{
              flex: "none",
              width: "min(84%, 320px)",
              boxSizing: "border-box",
              scrollSnapAlign: "start",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              padding: "18px 18px 20px",
              borderRadius: 20,
              background: "var(--card)",
              // Good news leans on the ink; a warning gets a red hairline
              // down its leading edge rather than a coloured block, which
              // would shout over the rest of the page.
              boxShadow: `inset 3px 0 0 ${tip.good ? "var(--ok)" : "var(--over)"}`,
              animation: "es-fade-up .55s cubic-bezier(.22,1,.36,1) backwards",
              animationDelay: `${(0.08 + i * 0.07).toFixed(2)}s`,
            }}
          >
            <p
              className="es-display"
              style={{ margin: 0, fontSize: 19, lineHeight: 1.25, letterSpacing: "-0.3px" }}
            >
              {tip.headline}
            </p>
            {tip.mark && <Mark mark={tip.mark} good={!!tip.good} />}
            {tip.detail && (
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.45, color: "var(--ink-3)" }}>{tip.detail}</p>
            )}
          </article>
        ))}
      </div>

      {tips.length > 1 && (
        <div style={{ display: "flex", gap: 5, justifyContent: "center", marginTop: 12 }} aria-hidden="true">
          {tips.map((t, i) => (
            <span
              key={t.id}
              style={{
                width: i === at ? 16 : 5,
                height: 5,
                borderRadius: 3,
                background: i === at ? "var(--ink)" : "var(--rule)",
                transition: "width .25s, background .25s",
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** The two drawings a tip can carry. Both are small on purpose. */
function Mark({ mark, good }: { mark: TipMark; good: boolean }) {
  const tone = good ? "var(--ok)" : "var(--over)";

  if (mark.type === "bars") {
    const peak = Math.max(...mark.values, 1);
    return (
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 44, marginTop: 2 }}>
        {mark.values.map((v, i) => (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <span
              style={{
                width: "100%",
                height: Math.max(3, (v / peak) * 30),
                borderRadius: 3,
                background: i === mark.highlight ? tone : "var(--rule)",
                transformOrigin: "bottom center",
                animation: "es-stub-in .5s cubic-bezier(.3,1.3,.4,1) backwards",
                animationDelay: `${(0.2 + i * 0.04).toFixed(2)}s`,
              }}
            />
            <span
              className="es-mono"
              style={{ fontSize: 11, color: i === mark.highlight ? tone : "var(--ink-4)" }}
            >
              {mark.labels[i]}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", background: "var(--rule-2)", marginTop: 2 }}>
      <span
        style={{
          width: `${Math.round(mark.share * 100)}%`,
          background: tone,
          transformOrigin: "left center",
          animation: "es-rule-in .6s cubic-bezier(.22,1,.36,1) .15s backwards",
        }}
      />
    </div>
  );
}
