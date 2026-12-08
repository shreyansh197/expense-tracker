"use client";

import { useEffect, useState } from "react";

export const PIN_LENGTH = 4;
const LENGTH = PIN_LENGTH;

/**
 * The keypad and the padlock, shared by the Lock settings page and the
 * lock screen itself, so setting a PIN and typing it look the same.
 */
/** A padlock drawn in ink. The shackle lifts open when the lock is off. */
export function Padlock({ closed }: { closed: boolean }) {
  return (
    <svg width="54" height="62" viewBox="0 0 54 62" fill="none" aria-hidden="true" style={{ flex: "none" }}>
      <path
        d="M15 28V18a12 12 0 0 1 24 0v10"
        stroke="var(--ink)"
        strokeWidth="5"
        strokeLinecap="round"
        style={{
          transform: closed ? "none" : "translate(9px, -7px) rotate(-14deg)",
          transformOrigin: "39px 28px",
          transition: "transform .5s cubic-bezier(.3,1.4,.5,1)",
        }}
      />
      <rect x="5" y="27" width="44" height="32" rx="7" fill={closed ? "var(--ink)" : "transparent"} stroke="var(--ink)" strokeWidth="4" style={{ transition: "fill .3s" }} />
      <circle cx="27" cy="41" r="4" fill={closed ? "var(--card)" : "var(--ink)"} style={{ transition: "fill .3s" }} />
      <path d="M27 44v6" stroke={closed ? "var(--card)" : "var(--ink)"} strokeWidth="3" strokeLinecap="round" style={{ transition: "stroke .3s" }} />
    </svg>
  );
}

/** Four rings that fill as you type, and a keypad. A ring is "not yet", a dot is "done". */
export function PinPad({ onDone, error }: { onDone: (pin: string) => void; error: string | null }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  // Not a functional update: the hand-off below is a side effect, and an
  // updater may run twice — which would check the PIN twice and spend two
  // of the attempts the lock screen allows.
  const press = (k: string) => {
    if (busy) return;
    if (k === "⌫") return setPin(pin.slice(0, -1));
    if (pin.length >= LENGTH) return;
    const next = pin + k;
    setPin(next);
    if (next.length === LENGTH) {
      setBusy(true);
      setTimeout(() => {
        onDone(next);
        setPin("");
        setBusy(false);
      }, 160);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("⌫");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <div
        key={error ?? "ok"}
        className={error ? "es-shake" : undefined}
        role="status"
        aria-label={`${pin.length} of ${LENGTH} digits entered`}
        style={{ display: "flex", justifyContent: "center", gap: 18, margin: "22px 0 6px" }}
      >
        {Array.from({ length: LENGTH }, (_, i) => (
          <span key={i} style={{ width: 15, height: 15, borderRadius: 8, boxShadow: "inset 0 0 0 1.5px var(--ink-3)", display: "grid", placeItems: "center" }}>
            {i < pin.length && <span className="es-dot-on" style={{ width: 15, height: 15, borderRadius: 8, background: "var(--ink)" }} />}
          </span>
        ))}
      </div>
      <p role="alert" style={{ minHeight: 18, fontSize: 12.5, color: "var(--over)", textAlign: "center", margin: "6px 0 12px" }}>
        {error}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, maxWidth: 300, margin: "0 auto" }}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k, i) =>
          k ? (
            <button
              key={i}
              type="button"
              onClick={() => press(k)}
              aria-label={k === "⌫" ? "Delete last digit" : k}
              className="es-press es-display"
              style={{ height: 58, borderRadius: 16, border: "none", background: k === "⌫" ? "transparent" : "var(--rule-2)", color: "var(--ink)", fontSize: k === "⌫" ? 20 : 24, cursor: "pointer" }}
            >
              {k}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </>
  );
}
