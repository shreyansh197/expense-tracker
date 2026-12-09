"use client";

import { useEffect, useRef, useState } from "react";
import { Stamp } from "@/components/paper/Stamp";
import { Btn } from "@/components/you/parts";
import "@/components/paper/paper.css";

/**
 * The month-end recap, played in the app on the 1st–3rd: the closed month as
 * a cut-paper title card that assembles — wordmark, category bars, the day
 * grid, then a solid verdict block. This is the recap *film's* language rebuilt
 * as a coded animation, so it runs on each person's real numbers rather than a
 * baked video, and reads as its own piece rather than the sign-in slip.
 *
 * One rAF clock drives every beat from `t` (seconds), so it can be made to
 * respect reduced motion by jumping to the end, and it never depends on the
 * frame before. Dismissing it is the caller's to remember (show once).
 */
export interface RecapCategory {
  label: string;
  amount: number;
  tint: string;
}

export interface RecapData {
  monthLabel: string; // "November"
  stampMonth: string; // "NOV"
  year: number;
  spent: number;
  budget: number;
  biggest: { label: string; amount: number };
  /** Top spend categories, biggest first. Falls back to `biggest` alone. */
  categories?: RecapCategory[];
  daysUnder: number;
  daysInMonth: number;
  /** budget − spent; negative when over. */
  diff: number;
  symbol?: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const eo = (p: number) => 1 - Math.pow(1 - p, 3);
const eob = (p: number) => {
  // a small overshoot and settle
  const c = 1.6;
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
};

function useClock(stopAt = 6.6): number {
  const [t, setT] = useState(0);
  const reduced = useRef(false);
  useEffect(() => {
    reduced.current =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced.current) {
      setT(stopAt);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const s = (now - start) / 1000;
      setT(s);
      if (s < stopAt) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stopAt]);
  return t;
}

export function MonthRecapFilm({
  data,
  onClose,
  onSeeMonth,
}: {
  data: RecapData;
  onClose: () => void;
  onSeeMonth?: () => void;
}) {
  const t = useClock();

  // It says aria-modal, so it has to behave like one: focus moves into the
  // film (screen readers announce "<Month> recap"), Escape closes it, the page
  // behind stops scrolling, and focus goes back where it was on close — the
  // same contract as the shared Sheet in you/parts.tsx.
  const dialog = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const back = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
      back?.focus?.();
    };
  }, []);
  const sym = data.symbol ?? "₹";
  const over = data.diff < 0;
  const spare = Math.abs(data.diff);
  const money = (n: number) => `${sym}${Math.max(0, Math.round(n)).toLocaleString("en-IN")}`;

  const cats: RecapCategory[] =
    data.categories && data.categories.length
      ? data.categories.slice(0, 4)
      : [{ label: data.biggest.label, amount: data.biggest.amount, tint: "var(--ink)" }];
  const catMax = Math.max(...cats.map((c) => c.amount), 1);

  const spentShown = Math.round(data.spent * eo(seg(t, 1.2, 2.3)));
  const spareShown = Math.round(spare * eo(seg(t, 4.5, 5.3)));

  // Title card: a cut-paper slab slides in, the wordmark cuts in behind it.
  const slab = eo(seg(t, 0.15, 0.9));
  const word = eo(seg(t, 0.45, 1.15));
  const verdict = eob(seg(t, 4.3, 5.0));

  return (
    <div
      ref={dialog}
      tabIndex={-1}
      className="es-home es-recap"
      role="dialog"
      aria-modal="true"
      aria-label={`${data.monthLabel} recap`}
      style={{ position: "fixed", inset: 0, zIndex: 120, display: "grid", placeItems: "center", padding: 20, overflowY: "auto", background: "var(--paper)" }}
    >
      <div
        style={{ position: "relative", width: "100%", maxWidth: 372, display: "flex", flexDirection: "column" }}
      >
        {/* ── Title card ─────────────────────────────── */}
        <div style={{ position: "relative", overflow: "hidden", paddingBottom: 6 }}>
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: -2,
              top: 10,
              width: 74,
              height: 74,
              borderRadius: 3,
              background: cats[0].tint,
              transform: `translateX(${(1 - slab) * -120}px) rotate(-6deg)`,
              opacity: 0.9,
            }}
          />
          <p
            className="es-mono"
            style={{ position: "relative", margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)", opacity: eo(seg(t, 0.7, 1.2)) }}
          >
            {data.stampMonth} {data.year} · WRAPPED
          </p>
          <h2
            className="es-display"
            style={{
              position: "relative",
              margin: "4px 0 0",
              fontSize: 46,
              lineHeight: 1,
              letterSpacing: "-1.8px",
              fontWeight: 600,
              clipPath: `inset(0 ${(1 - word) * 100}% 0 0)`,
            }}
          >
            {data.monthLabel}
          </h2>
        </div>

        {/* ── Spent ──────────────────────────────────── */}
        <div style={{ marginTop: 22, opacity: eo(seg(t, 1.0, 1.5)) }}>
          <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)", fontWeight: 600 }}>You spent</p>
          <p
            className="es-display"
            style={{ margin: "2px 0 0", fontSize: 40, lineHeight: 1.05, letterSpacing: "-1.4px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
          >
            {money(spentShown)}
            <span style={{ fontSize: 15, fontWeight: 600, color: "var(--ink-3)", letterSpacing: 0 }}> of {money(data.budget)}</span>
          </p>
        </div>

        {/* ── Category bars (the film's cut-paper signature) ── */}
        <div style={{ marginTop: 20, display: "grid", gap: 13 }}>
          {cats.map((c, i) => {
            const a = 2.0 + i * 0.22;
            const grow = eo(seg(t, a, a + 0.7));
            const w = (c.amount / catMax) * grow;
            return (
              <div key={c.label} style={{ opacity: eo(seg(t, a - 0.15, a + 0.2)) }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 600, marginBottom: 5 }}>
                  <span>{c.label}</span>
                  <span className="es-mono" style={{ color: "var(--ink-2)" }}>{money(c.amount)}</span>
                </div>
                <div style={{ height: 15, borderRadius: 2, background: "var(--rule-2)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${(w * 100).toFixed(2)}%`, borderRadius: 2, background: c.tint }} />
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Day grid ───────────────────────────────── */}
        <div style={{ marginTop: 22, opacity: eo(seg(t, 3.1, 3.5)) }}>
          <p style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 600 }}>
            <span className="es-display" style={{ fontSize: 20 }}>{data.daysUnder}</span>
            <span style={{ color: "var(--ink-2)" }}> of {data.daysInMonth} days under budget</span>
          </p>
          <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(16, 1fr)", gap: "8px 0", justifyItems: "center" }}>
            {Array.from({ length: data.daysInMonth }, (_, i) => {
              const on = i < data.daysUnder;
              const p = eob(seg(t, 3.2 + i * 0.016, 3.5 + i * 0.016));
              return (
                <span
                  key={i}
                  style={{
                    width: 12,
                    height: 12,
                    boxSizing: "border-box",
                    borderRadius: 6,
                    transform: `scale(${Math.max(0, p).toFixed(3)})`,
                    background: on ? "var(--ink)" : "transparent",
                    border: on ? "none" : "2px solid var(--rule)",
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* ── Verdict block (solid, reversed out) ────── */}
        <div
          style={{
            position: "relative",
            marginTop: 24,
            borderRadius: 14,
            padding: "20px 22px 22px",
            background: over ? "var(--over)" : "var(--ok)",
            transform: `scale(${Math.max(0, verdict).toFixed(3)})`,
            transformOrigin: "50% 60%",
            opacity: clamp01(verdict),
          }}
        >
          <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.6px", color: "var(--paper)", opacity: 0.85 }}>
            {over ? "OVER BUDGET BY" : "LEFT TO SPARE"}
          </p>
          <p
            className="es-display"
            style={{ margin: "6px 0 0", fontSize: 58, lineHeight: 1, letterSpacing: "-2.2px", fontWeight: 600, color: "var(--paper)", fontVariantNumeric: "tabular-nums" }}
          >
            {money(spareShown)}
          </p>
          {t > 4.6 && (
            <div style={{ position: "absolute", right: 14, top: 16 }}>
              <Stamp kind="double" tilt={-9} delay={0} size={17} style={{ color: "var(--paper)" }}>
                {over ? "Over" : "Under"}
              </Stamp>
            </div>
          )}
        </div>

        {/* ── Buttons ────────────────────────────────── */}
        <div
          style={{
            marginTop: 16,
            display: "flex",
            gap: 10,
            opacity: eo(seg(t, 5.4, 6.0)),
            transform: `translateY(${(1 - eo(seg(t, 5.4, 6.0))) * 10}px)`,
          }}
        >
          {onSeeMonth && (
            <Btn
              kind="ink"
              onClick={() => {
                onClose();
                onSeeMonth();
              }}
              style={{ flex: 1 }}
            >
              See {data.monthLabel}
            </Btn>
          )}
          <Btn onClick={onClose} style={{ flex: onSeeMonth ? "0 0 auto" : 1 }}>
            Done
          </Btn>
        </div>
      </div>
    </div>
  );
}
