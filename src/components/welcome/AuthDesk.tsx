"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { MonthRing, monthProgress } from "@/components/paper/MonthRing";

/**
 * The iPad's front door, in two pieces.
 *
 * AuthBrand is the left half: the mark (the same ring as the dock and the
 * launch splash), the name, and where you are in the first minute — your
 * month, your number, keeping it safe. AuthArt is a small drawing in ink
 * that fills the room the receipt card has to spare, one per step, each
 * acting out what the step is for. Both are decorative; the card says
 * everything in words. Reduce Motion stops every drawing on its finished
 * frame (paper.css).
 */

export type AuthStage = "budget" | "number" | "safe";

const STAGES: { id: AuthStage; label: string; sub: string }[] = [
  { id: "budget", label: "Your month", sub: "What comes in" },
  { id: "number", label: "Your number", sub: "What that makes today" },
  { id: "safe", label: "Keep it safe", sub: "An account keeps it" },
];

export function AuthBrand({ stage }: { stage: AuthStage | null }) {
  const { p, day, days } = monthProgress();
  const cur = stage ? STAGES.findIndex((s) => s.id === stage) : -1;
  const name = new Date().toLocaleString("en", { month: "long" });
  return (
    <section aria-label="ExpenStream" className="es-auth-brand">
      <span className="es-auth-ring">
        <MonthRing p={p} size={168} label={`${name}, day ${day} of ${days}`} />
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="es-display" style={{ fontSize: 54, lineHeight: 1, letterSpacing: "-1.4px" }}>
          ExpenStream
        </span>
        <span className="es-mono" style={{ fontSize: 13, letterSpacing: "0.26em", color: "var(--ink-3)" }}>
          SPEND BY THE DAY
        </span>
      </div>
      {cur >= 0 && (
        <ol aria-label="Getting started" className="es-auth-steps">
          {STAGES.map((s, i) => {
            const done = cur > i;
            const now = cur === i;
            return (
              <li key={s.id} aria-current={now ? "step" : undefined} style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 44 }}>
                <span className="es-auth-badge" data-state={now ? "now" : done ? "done" : "todo"}>
                  {done ? "✓" : i + 1}
                </span>
                <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <span style={{ fontSize: 16, fontWeight: now ? 700 : 500, color: now || done ? "var(--ink)" : "var(--ink-2)" }}>{s.label}</span>
                  <span style={{ fontSize: 12.5, color: "var(--ink-3)" }}>{s.sub}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

type ArtProps =
  | { kind: "budget"; month: string; rest: string; restLabel: string; days: string; perDay: string; example?: boolean }
  | { kind: "email" }
  | { kind: "totp" }
  | { kind: "forgot" };

const INK = { fill: "none", stroke: "var(--ink)", strokeWidth: 2.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** The receipt's height as drawn, before any scaling. */
const RECEIPT_H = 184;

/**
 * On a phone the drawing takes only the room that is left under the card, so
 * the buttons stay on screen: how much room there is decides its scale, and
 * under a sliver it is not drawn at all. paper.css reads --es-art-k on phones
 * only; the iPad layouts do not use it.
 */
function useFit(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const measure = () => setK(el.clientHeight < 72 ? 0 : Math.min(0.9, el.clientHeight / RECEIPT_H));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);
  return { ref, k };
}

export function AuthArt(props: ArtProps) {
  const { ref, k } = useFit(props.kind === "budget");
  const fit = k === null ? undefined : ({ "--es-art-k": String(k) } as CSSProperties);
  return (
    <div ref={ref} className="es-auth-art" aria-hidden="true" data-kind={props.kind} data-fit={k === 0 ? "none" : undefined} style={fit}>
      {props.kind === "budget" && (
        // A receipt feeding out of a printer: the month, the days left, and
        // what that makes a day. The text sits on the paper the whole time —
        // only the paper moves — so it is always readable.
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ width: 230, height: 16, borderRadius: 8, background: "var(--ink)", position: "relative", zIndex: 1 }} />
          <div style={{ width: 190, height: 168, overflow: "hidden", marginTop: -4, filter: "drop-shadow(0 3px 6px rgba(22,21,15,.14))" }}>
            <div className="es-auth-print">
              <div className="es-mono" style={{ position: "relative", background: "var(--paper)", padding: "18px 18px 14px", display: "flex", flexDirection: "column", gap: 10, fontSize: 13.5, letterSpacing: "0.05em", color: props.example ? "var(--ink-3)" : "var(--ink)" }}>
                {props.example && (
                  <span style={{ position: "absolute", top: 4, right: 12, fontSize: 11, letterSpacing: "0.14em", color: "var(--ink-3)" }}>EXAMPLE</span>
                )}
                <span style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>A MONTH</span>
                  <span>{props.month}</span>
                </span>
                <span style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>{props.restLabel}</span>
                  <span>{props.rest}</span>
                </span>
                <span style={{ display: "flex", justifyContent: "space-between", color: "var(--ink-3)" }}>
                  <span>DAYS LEFT</span>
                  <span>÷ {props.days}</span>
                </span>
                <span style={{ borderTop: "1.5px dashed var(--edge)" }} />
                <span style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, fontSize: 15 }}>
                  <span>A DAY</span>
                  <span>{props.perDay}</span>
                </span>
              </div>
              <div className="es-auth-tear" />
            </div>
          </div>
        </div>
      )}

      {props.kind === "email" && (
        // An envelope opening and a letter rising out of it. Back flap, then
        // the letter (clipped to the envelope so it only shows above the
        // pocket), then the pocket over it, then the front flap folding
        // up out of the way — drawn in that order so nothing comes from
        // behind something it should be in front of.
        <svg width={180} height={150} viewBox="0 0 190 158" overflow="visible">
          <defs>
            <clipPath id="es-auth-env">
              <rect x={20} y={-40} width={150} height={180} />
            </clipPath>
          </defs>
          <rect x={25} y={70} width={140} height={70} fill="var(--rule-2)" stroke="var(--ink)" strokeWidth={2.5} />
          <path d="M25 70 L95 28 L165 70 Z" fill="var(--rule-2)" stroke="var(--ink)" strokeWidth={2.5} strokeLinejoin="round" className="es-auth-flap-up" />
          <g clipPath="url(#es-auth-env)">
            <g className="es-auth-letter">
              <rect x={42} y={24} width={106} height={84} rx={4} fill="var(--raised, var(--paper))" stroke="var(--ink)" strokeWidth={2.5} />
              <path d="M58 44h54M58 57h74M58 70h44" {...INK} />
              <circle cx={132} cy={44} r={7} fill="var(--ok)" />
            </g>
          </g>
          <path d="M25 70 L95 112 L165 70 L165 140 L25 140 Z" fill="var(--card)" stroke="var(--ink)" strokeWidth={2.5} strokeLinejoin="round" />
          <path d="M25 140 L80 102 M165 140 L110 102" stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" />
          <path d="M25 70 L95 112 L165 70 Z" fill="var(--rule-2)" stroke="var(--ink)" strokeWidth={2.5} strokeLinejoin="round" className="es-auth-flap-shut" />
        </svg>
      )}

      {props.kind === "totp" && (
        // Six digits typing themselves in, then the padlock closing.
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {[4, 8, 2, 9, 1, 3].map((d, i) => (
            <span key={i} className="es-mono" style={{ width: 30, height: 44, borderBottom: "2px solid var(--ink)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
              <span className="es-auth-dig" style={{ animationDelay: `${(i * 0.35).toFixed(2)}s` }}>
                {d}
              </span>
            </span>
          ))}
          <svg width={54} height={64} viewBox="0 0 54 64" overflow="visible" style={{ marginLeft: 4 }}>
            <path d="M15 30V20a12 12 0 0 1 24 0v10" fill="none" stroke="var(--ink)" strokeWidth={4} strokeLinecap="round" className="es-auth-shackle" />
            <rect x={7} y={28} width={40} height={32} rx={7} fill="var(--ink)" />
            <circle cx={27} cy={44} r={4} fill="var(--paper)" />
          </svg>
        </div>
      )}

      {props.kind === "forgot" && (
        // A paper plane flying the link to an envelope, along a dotted path.
        <div style={{ position: "relative", width: 360, height: 170, maxWidth: "100%" }}>
          <svg width={360} height={170} viewBox="0 0 360 170" style={{ position: "absolute", inset: 0 }}>
            <path d="M20 150 C 110 150, 120 40, 210 60 S 320 120, 340 30" fill="none" stroke="var(--ink-5)" strokeWidth={2} strokeDasharray="3 7" strokeLinecap="round" />
            <rect x={312} y={8} width={40} height={30} rx={3} fill="var(--raised, var(--paper))" stroke="var(--ink)" strokeWidth={2} />
            <path d="M312 10l20 14 20-14" fill="none" stroke="var(--ink)" strokeWidth={2} />
          </svg>
          <svg width={36} height={28} viewBox="0 0 36 28" className="es-auth-plane">
            <path d="M2 14L34 2 22 26l-6-9z" fill="var(--raised, var(--paper))" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" />
            <path d="M16 17L34 2" stroke="var(--ink)" strokeWidth={1.5} />
          </svg>
        </div>
      )}
    </div>
  );
}
