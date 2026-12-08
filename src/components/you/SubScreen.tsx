"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import "@/components/paper/paper.css";

/**
 * The shell a settings screen opens into: a back arrow, a title, and the
 * page. No dock — on a drill-in the way out is the way you came, and a
 * dock here would offer three ways to leave a screen with one job.
 */
export function SubScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="es-home" style={{ minHeight: "100dvh", background: "var(--paper)" }}>
      <div
        style={{
          // width + border-box, not margin auto alone: `margin: 0 auto`
          // on a column flex item turns off the stretch that would have
          // sized it to the screen, and it takes its max-content width
          // instead — 430 on a 390 phone, clipped by the shell.
          width: "100%",
          maxWidth: 430,
          marginInline: "auto",
          boxSizing: "border-box",
          padding: "22px 20px calc(28px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Link
            href="/settings"
            aria-label="Back to settings"
            className="es-press"
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              border: "1px solid var(--rule)",
              display: "grid",
              placeItems: "center",
              flex: "none",
            }}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <h1 className="es-display" style={{ fontSize: 24, margin: 0, letterSpacing: "-0.5px" }}>
            {title}
          </h1>
        </div>
        {children}
      </div>
    </div>
  );
}
