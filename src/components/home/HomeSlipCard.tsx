"use client";

import { useState } from "react";
import { Stamp } from "@/components/paper/Stamp";
import { Btn, Said } from "@/components/you/parts";
import { useEveningNudge } from "@/components/you/useEveningNudge";
import type { HomeSlip } from "./useHomeSlip";

interface Props {
  slip: HomeSlip;
  formatCurrency: (n: number) => string;
  onDismiss: (slip: HomeSlip) => void;
  onOpenMonth: (month: number, year: number) => void;
}

/**
 * A slip of paper tucked under the number: one thing worth saying today,
 * said once. Closing it is the same as acting on it — neither comes back.
 */
export function HomeSlipCard({ slip, formatCurrency, onDismiss, onOpenMonth }: Props) {
  const [leaving, setLeaving] = useState(false);
  const nudge = useEveningNudge();
  const [done, setDone] = useState(false);

  const close = () => {
    setLeaving(true);
    setTimeout(() => onDismiss(slip), 260);
  };

  return (
    <section
      aria-label={slip.kind === "recap" ? `${slip.label} closed` : "Evening reminder"}
      className="es-pad"
      style={{ marginTop: 14 }}
    >
      <div
        className={leaving ? "es-slip es-slip-out" : "es-slip"}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "14px 14px 14px 16px",
          borderRadius: 16,
          background: "var(--card)",
          boxShadow: "0 1px 0 var(--rule-2)",
        }}
      >
        {slip.kind === "recap" ? (
          <>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
                {slip.label.toUpperCase()} · CLOSED
              </p>
              <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35, color: "var(--ink)" }}>
                {formatCurrency(Math.round(slip.spent))} of {formatCurrency(Math.round(slip.budget))}
                {" — "}
                <strong style={{ fontWeight: 650, color: slip.over ? "var(--over)" : "var(--ink)" }}>
                  {formatCurrency(Math.round(slip.diff))} {slip.over ? "over" : "to spare"}
                </strong>
                .
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn
                  small
                  kind="ink"
                  onClick={() => {
                    onDismiss(slip);
                    onOpenMonth(slip.month, slip.year);
                  }}
                >
                  See {slip.label}
                </Btn>
                <Btn small onClick={close}>
                  Done
                </Btn>
              </div>
            </div>
            <Stamp kind="double" tilt={-9} delay={0.4} size={14} style={slip.over ? undefined : { color: "var(--ok)" }}>
              {slip.over ? "Over" : "Under"}
            </Stamp>
          </>
        ) : (
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* One button that leads to the system's question, and a quiet
                way to put the card away — not a second button that looks
                like an answer to it. */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
                EVENING REMINDER
              </p>
              {!done && (
                <button
                  type="button"
                  className="es-btn es-press"
                  aria-label="Dismiss"
                  onClick={close}
                  disabled={nudge.busy}
                  style={{ width: 28, height: 28, margin: "-6px -6px -6px 0", borderRadius: 14, color: "var(--ink-3)", display: "grid", placeItems: "center" }}
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
                    <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
                  </svg>
                </button>
              )}
            </div>
            <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35, color: "var(--ink)" }}>
              Want a note at 9 pm with what today came to — or a nudge if nothing&apos;s logged?
            </p>
            {done ? (
              <Said tone="ok">Done. You can switch it off in You.</Said>
            ) : (
              <>
                <div style={{ display: "flex", gap: 8 }}>
                  <Btn
                    small
                    kind="ink"
                    disabled={nudge.busy}
                    onClick={async () => {
                      if (await nudge.set(true)) {
                        setDone(true);
                        setTimeout(close, 1600);
                      }
                    }}
                  >
                    Remind me
                  </Btn>
                </div>
                {nudge.message && <Said tone="err">{nudge.message}</Said>}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
