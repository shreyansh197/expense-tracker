"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Fold } from "@/components/paper/Fold";

const KEY = "expenstream-year-seen";
const noop = () => () => {};

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * In the first week of January, once: last year is ready to look at.
 * A strip, not a takeover — the year card is a thing to choose to watch.
 */
export function YearSlip({ now = new Date() }: { now?: Date }) {
  const seen = useSyncExternalStore(noop, read, () => "ssr");
  const [gone, setGone] = useState(false);
  const year = now.getFullYear() - 1;
  if (gone || now.getMonth() !== 0 || now.getDate() > 7 || seen === "ssr" || seen === String(year)) return null;

  const done = () => {
    try {
      localStorage.setItem(KEY, String(year));
    } catch {
      /* private mode: it shows again, which is harmless */
    }
    setGone(true);
  };

  return (
    <section aria-label={`${year}, on paper`} className="es-pad" style={{ marginTop: 14 }}>
      <div className="es-tear-top" />
      <div style={{ background: "var(--card)", display: "flex", alignItems: "center", gap: 12, padding: "6px 12px 10px" }}>
        <Fold kind="balloon" size={40} still />
        <Link href={`/year?y=${year}`} onClick={done} className="es-press" style={{ flex: 1, color: "inherit", textDecoration: "none" }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 650 }}>{year}, on paper</span>
          <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-3)" }}>The year tears off a month at a time →</span>
        </Link>
        <button type="button" className="es-btn es-hit" onClick={done} aria-label="Not now" style={{ width: 36, height: 36, color: "var(--ink-3)" }}>
          ×
        </button>
      </div>
      <div className="es-tear-bottom" />
    </section>
  );
}
