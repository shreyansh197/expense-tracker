"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SubScreen } from "@/components/you/SubScreen";
import { YearCard } from "./YearCard";
import { markDiscovered } from "@/lib/discover";

/** The year the card opens on: last year in the first week of January, else this one. */
export function defaultYear(now: Date = new Date()): number {
  return now.getMonth() === 0 && now.getDate() <= 7 ? now.getFullYear() - 1 : now.getFullYear();
}

export function YearScreen() {
  // Seen it: Today's "Things to try" ticks it off.
  useEffect(() => markDiscovered("year"), []);
  const params = useSearchParams();
  const router = useRouter();
  const now = new Date();
  const asked = Number.parseInt(params.get("y") ?? "", 10);
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= now.getFullYear() ? asked : defaultYear(now);
  const go = (y: number) => router.replace(`/year?y=${y}`, { scroll: false });

  return (
    <SubScreen title="Your year">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: -4 }}>
        <button type="button" className="es-btn es-press" onClick={() => go(year - 1)} aria-label={`${year - 1}`} disabled={year <= 2000} style={{ width: 44, height: 44, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 18 }}>
          ‹
        </button>
        <span className="es-mono" style={{ flex: 1, textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>
          {year}
        </span>
        <button
          type="button"
          className="es-btn es-press"
          onClick={() => go(year + 1)}
          aria-label={`${year + 1}`}
          disabled={year >= now.getFullYear()}
          style={{ width: 44, height: 44, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 18, opacity: year >= now.getFullYear() ? 0.35 : 1 }}
        >
          ›
        </button>
      </div>
      <YearCard key={year} year={year} />
    </SubScreen>
  );
}
