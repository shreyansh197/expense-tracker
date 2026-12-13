"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  TRY_KEYS,
  closeDiscover,
  featureFor,
  nextToTry,
  parseDiscover,
  readDiscover,
  subscribeDiscover,
  type DiscoverKey,
} from "@/lib/discover";

/**
 * "Things to try": a slip under Today's number with the next few things
 * the app can do that this person hasn't used yet. Each ticks itself off
 * the first time it is used, wherever that happens, and the slip goes
 * when they all have — or for good with its ×.
 */
export function TryCard() {
  const raw = useSyncExternalStore(subscribeDiscover, readDiscover, () => "ssr");
  const state = useMemo(() => parseDiscover(raw === "ssr" ? null : raw), [raw]);
  const router = useRouter();
  const next = nextToTry(state);
  if (raw === "ssr" || state.off || next.length === 0) return null;

  const go = (key: DiscoverKey) => {
    switch (key) {
      case "ask":
        // The form is the dock's plus on every screen; Should I? is on it
        // as soon as there is an amount.
        document.querySelector<HTMLElement>('button[aria-label="Log a spend"]')?.click();
        return;
      case "wish":
        router.push("/wishlist");
        return;
      case "import":
        router.push("/settings/data#statement");
        return;
      case "hadchose":
      case "card":
        router.push("/analytics");
        return;
      case "year":
        router.push(`/year?y=${new Date().getFullYear()}`);
        return;
    }
  };

  const tried = state.done.length;
  return (
    <section aria-label="Things to try" className="es-pad" style={{ marginTop: 14 }}>
      <div className="es-tear-top" />
      <div style={{ background: "var(--card)", padding: "4px 6px 8px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <p className="es-mono" style={{ flex: 1, margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
            THINGS TO TRY · {tried} OF {TRY_KEYS.length}
          </p>
          <button type="button" className="es-btn es-hit" onClick={closeDiscover} aria-label="Hide things to try" style={{ width: 36, height: 36, color: "var(--ink-3)", fontSize: 18 }}>
            ×
          </button>
        </div>
        <ul style={{ listStyle: "none", margin: 0, padding: "0 10px 0 0" }}>
          {next.map((key, i) => {
            const f = featureFor(key);
            return (
              <li key={key} style={{ borderTop: i ? "1px dashed var(--rule)" : "none" }}>
                <button
                  type="button"
                  className="es-btn es-press"
                  onClick={() => go(key)}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "9px 0", textAlign: "left" }}
                >
                  <span aria-hidden="true" style={{ width: 18, height: 18, flex: "none", borderRadius: 9, boxShadow: "inset 0 0 0 1.5px var(--edge)" }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14.5, fontWeight: 650 }}>{f.title}</span>
                    <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-3)", marginTop: 1 }}>{f.how}</span>
                  </span>
                  <span aria-hidden="true" style={{ color: "var(--ink-3)", fontSize: 15 }}>
                    →
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="es-tear-bottom" />
    </section>
  );
}
