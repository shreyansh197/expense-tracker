"use client";

/**
 * Desk objects drawn in one ink line, the same hand as the padlock and the
 * stamps. Each sits in a flow and animates in with the content around it.
 * All decorative, so aria-hidden.
 */

const STROKE = {
  fill: "none",
  stroke: "var(--ink)",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Receipts sliding into a folder, with a tick — "keep it safe". */
export function Folder({ size = 118 }: { size?: number }) {
  return (
    <svg width={size} viewBox="0 0 132 96" aria-hidden="true" style={{ display: "block" }} {...STROKE}>
      <path d="M14 36h30l8 8h66v40a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z" fill="var(--rule-2)" />
      <g className="es-fold-paper">
        <path d="M30 14h36v44H30z" fill="var(--card)" transform="rotate(-8 48 36)" />
        <path d="M58 8h40v50H58z" fill="var(--paper)" />
        <path d="M66 20h24M66 29h17M66 38h21" stroke="var(--ink-3)" strokeWidth={1.4} />
      </g>
      <path d="M9 52h114l-5 32a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z" fill="var(--card)" />
      <g className="es-fold-tick" style={{ transformBox: "fill-box", transformOrigin: "center" }}>
        <circle cx="108" cy="52" r="13" fill="var(--ok)" stroke="var(--paper)" strokeWidth={3} />
        <path d="M102 52l4.5 4.5 8-9" stroke="var(--paper)" strokeWidth={2.4} />
      </g>
    </svg>
  );
}

/** A stamped envelope — the email step. */
export function Envelope({ size = 112 }: { size?: number }) {
  return (
    <svg width={size} viewBox="0 0 120 84" aria-hidden="true" style={{ display: "block" }} {...STROKE}>
      <rect x="8" y="12" width="104" height="64" rx="5" fill="var(--card)" />
      <path d="M22 50h36M22 61h24" stroke="var(--ink-3)" strokeWidth={1.4} />
      <rect x="84" y="20" width="20" height="24" stroke="var(--ink-3)" strokeDasharray="2 2.6" />
      <circle cx="94" cy="32" r="5" stroke="var(--ink-3)" />
      <path d="M52 24q4-4 8 0t8 0t8 0M52 31q4-4 8 0t8 0t8 0" stroke="var(--ink-3)" strokeWidth={1.4} />
      <path d="M8 18l52 34 52-34" />
    </svg>
  );
}
