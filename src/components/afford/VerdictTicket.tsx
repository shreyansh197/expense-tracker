"use client";

import type { CSSProperties, ReactNode } from "react";
import { Fold, type FoldKind } from "@/components/paper/Fold";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { verdictWords, type Fold as Verdict } from "@/lib/wishlist";
import type { AffordAnswer } from "@/lib/affordability";
import "@/components/paper/folds.css";

const FOLD: Record<Verdict, FoldKind> = { go: "crane", wait: "plane", over: "crumple" };
const INK: Record<Verdict, string> = { go: "var(--ok)", wait: "var(--over)", over: "var(--ink-3)" };

/**
 * The answer to "should I?", as a ticket: a stamp, the fold that goes with
 * it, one sentence and two numbers. The same ticket answers on the log form
 * and in the wishlist, so a person learns to read it once.
 */
export function VerdictTicket({
  title,
  fold,
  answer,
  remainingDays,
  money,
  children,
  style,
}: {
  /** "THE PHONE · ₹18,000" */
  title: string;
  fold: Verdict;
  answer: AffordAnswer;
  remainingDays: number;
  money: (n: number) => string;
  /** The buttons, under the perforation. */
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const w = verdictWords(fold, answer, money, remainingDays);
  // On an iPad the sheet is a centred card, not a drawer: the fold has room.
  const roomy = useLayoutTier() !== "phone";
  return (
    <div style={{ filter: "drop-shadow(0 2px 0 rgba(42,39,33,.12))", ["--tear-fill" as string]: "var(--ticket)", ...style } as CSSProperties} aria-live="polite">
      <div className="es-tear-top" />
      <div style={{ background: "var(--ticket)", padding: "8px 18px 16px", position: "relative" }}>
        <p className="es-mono" style={{ margin: 0, fontSize: 11, color: "var(--ink-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 112 }}>
          {title}
        </p>
        <span className="es-slam" style={{ position: "absolute", right: 16, top: 14, color: INK[fold], ["--slam-tilt" as string]: fold === "wait" ? "3deg" : "-8deg" } as CSSProperties}>
          {w.stamp}
        </span>
        <div style={{ display: "grid", placeItems: "center", height: roomy ? 148 : 118, marginTop: 6 }}>
          <Fold kind={FOLD[fold]} size={roomy ? 140 : 112} popper={fold === "go"} key={fold} />
        </div>
        <p style={{ margin: "6px 0 0", fontSize: 18, lineHeight: 1.35, fontWeight: 600, letterSpacing: "-0.2px" }}>{w.sentence}</p>
        <div style={{ marginTop: 10 }}>
          {w.rows.map(([k, v]) => (
            <p key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, margin: 0, padding: "9px 0", borderTop: "1px dashed var(--rule)", fontSize: 14 }}>
              <span style={{ color: "var(--ink-3)" }}>{k}</span>
              <span className="es-mono" style={{ fontSize: 13.5, color: "var(--ink)", textAlign: "right" }}>
                {v}
              </span>
            </p>
          ))}
        </div>
      </div>
      {children && (
        <>
          <div style={{ background: "var(--ticket)", paddingTop: 2 }}>
            <div className="es-perf" style={{ ["--notch-fill" as string]: "var(--raised)" } as CSSProperties} />
          </div>
          <div style={{ background: "var(--ticket)", padding: "14px 18px 16px", display: "flex", gap: 10 }}>{children}</div>
        </>
      )}
      <div className="es-tear-bottom" />
    </div>
  );
}
