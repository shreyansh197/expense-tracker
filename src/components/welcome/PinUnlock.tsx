"use client";

import { useState } from "react";
import { Btn } from "@/components/you/parts";
import { Padlock, PinPad } from "@/components/you/PinPad";
import { MonthRing, monthProgress } from "@/components/paper/MonthRing";
import { useAuth } from "@/components/providers/AuthProvider";
import { useStandingDock } from "@/hooks/useLayoutTier";
import "@/components/paper/paper.css";

/**
 * The lock screen, in the same paper and with the same keypad you set the
 * PIN on. Covers everything, so nothing behind it shows while it is up.
 */
export function PinUnlock({
  onVerify,
  onSignOut,
}: {
  onVerify: (pin: string) => Promise<boolean | "locked-out">;
  /** Turns the PIN off and signs out: signing back in is the way past a
   *  forgotten PIN, so the old one must not be waiting on the other side. */
  onSignOut: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [lockedOut, setLockedOut] = useState(false);
  const [opening, setOpening] = useState(false);
  /** An iPad landscape: the night-ink lock, the welcome on the left and
   *  big round keys on the right. */
  const desk = useStandingDock();
  const { user } = useAuth();

  const check = async (pin: string) => {
    const result = await onVerify(pin);
    if (result === "locked-out") {
      setLockedOut(true);
      setError(null);
    } else if (!result) {
      setError("That's not it. Try again.");
    } else {
      // The shackle lifts before the screen goes; the parent unmounts us.
      setOpening(true);
    }
  };

  if (desk && !lockedOut) {
    const first = user?.name?.split(" ")[0];
    return (
      <div className="es-home es-lock-desk" role="dialog" aria-modal="true" aria-label="ExpenStream is locked" style={{ position: "fixed", inset: 0, zIndex: 999, minHeight: 0 }}>
        <div className="es-page-in" style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 120 }}>
          <section style={{ display: "flex", flexDirection: "column", gap: 18, width: 360 }}>
            <MonthRing p={monthProgress().p} size={64} />
            <h1 className="es-display" style={{ margin: 0, fontSize: 44, lineHeight: 1.02, letterSpacing: "-1px" }}>
              {first ? `Welcome back, ${first}` : "Welcome back"}
            </h1>
            <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: "var(--ink-3)" }}>Enter your PIN — or just type it on your keyboard.</p>
            <button
              type="button"
              className="es-btn"
              onClick={onSignOut}
              style={{ alignSelf: "flex-start", marginTop: 18, padding: "8px 0", fontSize: 14, fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}
            >
              Forgot it? Sign in again
            </button>
          </section>
          <div style={{ width: 330 }}>
            <PinPad onDone={(p) => void check(p)} error={error} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="es-home"
      role="dialog"
      aria-modal="true"
      aria-label="ExpenStream is locked"
      style={{ position: "fixed", inset: 0, zIndex: 999, minHeight: 0, overflowY: "auto" }}
    >
      <div
        className="es-page-in"
        style={{
          minHeight: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "calc(28px + env(safe-area-inset-top, 0px)) 24px calc(28px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <Padlock closed={!opening} />
        <h1 className="es-display" style={{ margin: "18px 0 4px", fontSize: 26, letterSpacing: "-0.6px", fontWeight: 600 }}>
          {lockedOut ? "Locked for now" : "Enter your PIN"}
        </h1>
        {lockedOut ? (
          <>
            <p style={{ margin: "6px 0 22px", maxWidth: 300, textAlign: "center", fontSize: 14, lineHeight: 1.45, color: "var(--ink-3)" }}>
              Too many wrong tries. Wait a little and try again, or sign out — signing back in resets the PIN.
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <Btn onClick={() => setLockedOut(false)}>Try again</Btn>
              <Btn kind="ink" onClick={onSignOut}>
                Sign out
              </Btn>
            </div>
          </>
        ) : (
          <>
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-3)" }}>Your entries stay on this device until you do.</p>
            <div style={{ width: "100%", maxWidth: 320 }}>
              <PinPad onDone={(p) => void check(p)} error={error} />
            </div>
            <button
              type="button"
              className="es-btn"
              onClick={onSignOut}
              style={{ marginTop: 18, fontSize: 13, color: "var(--ink-3)", textDecoration: "underline", textUnderlineOffset: 3 }}
            >
              Forgot it? Sign out
            </button>
          </>
        )}
      </div>
    </div>
  );
}
