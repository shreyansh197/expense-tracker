import type { ReactNode } from "react";
import "./paper.css";

/**
 * The page for when something went wrong: a receipt torn off short.
 * Used by the error page, the not-found page and the error boundary, so a
 * failure looks like part of the same app rather than a different one.
 */
export function Mishap({ kicker, title, children, actions }: { kicker: string; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="es-home" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
      <div className="es-page-in" style={{ width: "100%", maxWidth: 360, textAlign: "center" }}>
        <svg width="76" height="92" viewBox="0 0 76 92" aria-hidden="true" style={{ display: "block", margin: "0 auto 22px" }}>
          <path
            d="M8 4h60v66l-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6z"
            fill="var(--card)"
            stroke="var(--rule)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M20 22h36M20 34h24M20 46h30" stroke="var(--ink-4)" strokeWidth="3" strokeLinecap="round" />
          <path d="M20 58h14" stroke="var(--over)" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)" }}>
          {kicker}
        </p>
        <h1 className="es-display" style={{ margin: "8px 0 8px", fontSize: 28, letterSpacing: "-0.8px", fontWeight: 600 }}>
          {title}
        </h1>
        <p style={{ margin: "0 0 22px", fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>{children}</p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>{actions}</div>
      </div>
    </div>
  );
}

/** A button-shaped link or button, in the two weights the app uses. */
export const mishapButton = (ink: boolean) =>
  ({
    height: 46,
    padding: "0 18px",
    borderRadius: 13,
    display: "inline-grid",
    placeItems: "center",
    fontSize: 15,
    fontWeight: 650,
    textDecoration: "none",
    cursor: "pointer",
    background: ink ? "var(--ink)" : "transparent",
    color: ink ? "var(--paper)" : "var(--ink)",
    border: ink ? "1px solid var(--ink)" : "1px solid var(--rule)",
  }) as const;
