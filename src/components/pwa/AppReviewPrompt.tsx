"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Stamp } from "@/components/paper/Stamp";
import "@/components/paper/paper.css";

const PROMPT_KEY = "expenstream-review-prompt";
const USAGE_KEY = "expenstream-usage-days";

/**
 * After seven different days of use, once every ninety: a small card above
 * the dock with a stamp for the week kept, and one ask — pass the app on.
 * It shares the app itself (the phone's share sheet, or a copied link), not
 * a store page or a repository, and it never asks again for three months
 * whichever button you press.
 */
export function AppReviewPrompt() {
  const { isAuthenticated } = useAuth();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") return;
    let show = false;
    try {
      const today = new Date().toDateString();
      const stored = JSON.parse(localStorage.getItem(USAGE_KEY) ?? "[]") as unknown;
      const days = Array.isArray(stored) ? (stored as string[]) : [];
      if (!days.includes(today)) {
        days.push(today);
        // keep only the last 30 days to avoid unbounded growth
        localStorage.setItem(USAGE_KEY, JSON.stringify(days.slice(-30)));
      }
      const lastShown = Number(localStorage.getItem(PROMPT_KEY) ?? 0);
      const daysSinceLast = (Date.now() - lastShown) / 86_400_000;
      show = days.length >= 7 && daysSinceLast > 90;
    } catch {
      /* no storage: never ask */
    }
    const id = requestAnimationFrame(() => setVisible(show));
    return () => cancelAnimationFrame(id);
  }, [isAuthenticated]);

  const dismiss = () => {
    try {
      localStorage.setItem(PROMPT_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  const share = async () => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: "ExpenStream", text: "The expense app I've been using.", url });
        dismiss();
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(dismiss, 1400);
    } catch {
      /* share sheet closed: leave the card up */
    }
  };

  if (!visible) return null;

  return (
    <div className="es-tokens">
      <div
        role="dialog"
        aria-label="Share ExpenStream"
        className="es-toast"
        style={{
          position: "fixed",
          left: "50%",
          transform: "translateX(-50%)",
          bottom: "calc(106px + env(safe-area-inset-bottom, 0px))",
          width: "min(100% - 48px, 382px)",
          zIndex: 74,
          flexDirection: "column",
          alignItems: "stretch",
          gap: 12,
          padding: "16px 16px 14px",
          borderRadius: 20,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ ["--ink" as string]: "var(--on-dock)" }}>
            <Stamp lead="A week" tilt={-8} delay={0.2} size={12}>
              KEPT
            </Stamp>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>Seven days of keeping it.</p>
            <p style={{ margin: "3px 0 0", fontSize: 13, lineHeight: 1.4, color: "var(--dock-dim)" }}>
              If it&apos;s helping, pass it to someone who&apos;d use it.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="es-bar-btn" onClick={share} style={{ flex: 1, justifyContent: "center", minHeight: 44 }}>
            {copied ? "Link copied" : "Share ExpenStream"}
          </button>
          <button
            type="button"
            className="es-bar-btn"
            onClick={dismiss}
            aria-label="Dismiss review prompt"
            style={{ background: "transparent", color: "var(--dock-dim)", minHeight: 44 }}
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
