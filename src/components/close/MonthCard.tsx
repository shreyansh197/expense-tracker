"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Fold } from "@/components/paper/Fold";
import { Btn } from "@/components/you/parts";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useDialog } from "@/hooks/useDialog";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { resolveMonthBudget } from "@/lib/notificationDigest";
import { closeLine, monthCardData, ordinal } from "@/lib/monthClose";
import { shareCard } from "@/lib/shareCard";
import "@/components/paper/paper.css";
import "@/components/paper/folds.css";
import { markDiscovered } from "@/lib/discover";

/**
 * The month, closed: a ticket worth keeping, and worth sending.
 *
 * Two shapes. A month that held gets the crane and a popper; one that got
 * away gets the crumple, in grey, with no red banner and no streak broken —
 * the paper just does not fold as neatly. Either way: one sentence, one
 * figure, one fact that makes the figure mean something, and the month's
 * days as dots. The share picture is drawn from the same numbers and holds
 * nothing else: no budget, no categories, no balance.
 */
export function MonthCard({
  month,
  year,
  onClose,
  onSeeMonth,
}: {
  month: number;
  year: number;
  onClose: () => void;
  onSeeMonth?: () => void;
}) {
  // Seen it: Today's "Things to try" ticks it off.
  useEffect(() => markDiscovered("card"), []);
  const all = useAllExpenses();
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const dialog = useDialog<HTMLDivElement>(onClose);
  const [shareSaid, setShareSaid] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const roomy = useLayoutTier() !== "phone";

  const data = useMemo(
    () => (all ? monthCardData(all, month, year, (m, y) => resolveMonthBudget(settings, m, y)) : null),
    [all, month, year, settings],
  );

  const money = (n: number) => formatCurrency(Math.round(Math.abs(n)));
  const c = data?.close;
  const short = new Date(year, month - 1, 1).toLocaleString("en", { month: "short" }).toUpperCase();
  const stampText = `${short} '${String(year).slice(2)}`;
  const headline = c ? (c.held ? `${c.name} behaved.` : `${c.name} got away.`) : "";
  const fact = c
    ? c.held
      ? `${c.daysInside} ${c.daysInside === 1 ? "day" : "days"} inside the day's share`
      : c.worstWeekStart
        ? `The week of the ${ordinal(c.worstWeekStart)} did most of it`
        : `${c.daysInside} ${c.daysInside === 1 ? "day" : "days"} inside the day's share`
    : "";

  const share = async () => {
    if (!c || !data) return;
    setSharing(true);
    setShareSaid(null);
    try {
      const outcome = await shareCard(
        {
          kind: "month",
          held: c.held,
          kicker: `${c.name.toUpperCase()} IS CLOSED`,
          stamp: stampText,
          headline,
          figure: money(c.diff),
          line: closeLine(c),
          fact,
          days: data.days,
          since: data.since,
        },
        `expenstream-${year}-${String(month).padStart(2, "0")}.png`,
        headline,
      );
      if (outcome === "saved") setShareSaid("Saved the picture.");
    } catch (err) {
      setShareSaid(err instanceof Error ? err.message : "Could not make the picture.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      ref={dialog}
      tabIndex={-1}
      className="es-home es-recap"
      role="dialog"
      aria-modal="true"
      aria-label={`${c?.name ?? "Month"} is closed`}
      style={{ position: "fixed", inset: 0, zIndex: 120, display: "grid", placeItems: "center", padding: "calc(16px + env(safe-area-inset-top, 0px)) 18px calc(16px + env(safe-area-inset-bottom, 0px))", overflowY: "auto", background: "var(--paper)" }}
    >
      {!c || !data ? (
        <p role="status" className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
          READING THE MONTH
        </p>
      ) : (
        <div className="es-close" style={{ width: "100%" }}>
          <div className="es-close-card" style={{ transform: `rotate(${c.held ? -0.8 : 0.8}deg)`, filter: "drop-shadow(0 3px 0 rgba(42,39,33,.14))" }}>
            <div className="es-tear-top" />
            <div style={{ background: "var(--card)", padding: "6px 20px 18px", position: "relative" }}>
              <p className="es-mono" style={{ margin: 0, fontSize: 11, color: "var(--ink-3)" }}>
                {c.name.toUpperCase()} IS CLOSED
              </p>
              <span
                className="es-slam"
                aria-hidden="true"
                style={{ position: "absolute", right: 18, top: 16, color: c.held ? "var(--ok)" : "var(--ink-3)", ["--slam-delay" as string]: ".9s" } as CSSProperties}
              >
                {stampText}
              </span>
              <div style={{ display: "grid", placeItems: "center", height: roomy ? 176 : 150, marginTop: 8 }}>
                <Fold kind={c.held ? "crane" : "crumple"} size={roomy ? 186 : 150} popper={c.held} delay={c.held ? 0.3 : 0} />
              </div>
              <p style={{ margin: "8px 0 0", textAlign: "center", fontSize: 21, fontWeight: 650, letterSpacing: "-0.3px" }}>{headline}</p>
              <p
                className="es-display"
                style={{ margin: "4px 0 0", textAlign: "center", fontSize: roomy ? 72 : 58, lineHeight: 1, letterSpacing: "-2px", color: c.held ? "var(--ink)" : "var(--over)", animation: "es-fade-up .6s ease-out .5s backwards" }}
              >
                {money(c.diff)}
              </p>
              <p style={{ margin: "6px 0 0", textAlign: "center", fontSize: 14.5, color: "var(--ink-2)" }}>{closeLine(c)}</p>
            </div>
            <div style={{ background: "var(--card)", paddingTop: 2 }}>
              <div className="es-perf" />
            </div>
            <div style={{ background: "var(--card)", padding: "16px 20px 16px" }}>
              <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(16, 1fr)", gap: "8px 0", justifyItems: "center" }}>
                {data.days.map((d, i) => (
                  <span
                    key={i}
                    style={{
                      width: 11,
                      height: 11,
                      boxSizing: "border-box",
                      borderRadius: 6,
                      background: d === "none" ? "transparent" : d === "over" ? "var(--over)" : "var(--ink-2)",
                      border: d === "none" ? "2px solid var(--rule)" : "none",
                      animation: `es-dot-pop .3s cubic-bezier(.3,1.5,.5,1) ${(0.8 + i * 0.02).toFixed(2)}s backwards`,
                    }}
                  />
                ))}
              </div>
              <p style={{ margin: "12px 0 0", textAlign: "center", fontSize: 13.5, color: "var(--ink-2)" }}>{fact}</p>
              <p className="es-mono" style={{ margin: "14px 0 0", textAlign: "center", fontSize: 11, color: "var(--ink-3)" }}>
                EXPENSTREAM · KEPT SINCE {data.since}
              </p>
            </div>
            <div className="es-tear-bottom" />
          </div>

          <div className="es-close-act">
          <p className="es-close-aside">
            {c.held
              ? "Worth keeping. The picture holds what the card shows and nothing more: no budget, no categories, no balance."
              : "Worth keeping too. A month that got away is easier to learn from on paper than in memory."}
          </p>
          {!c.held && (
            <p style={{ margin: "14px 4px 0", fontSize: 13, color: "var(--ink-3)", textAlign: "center" }}>
              No red banner, no streak broken. The paper just does not fold as neatly.
            </p>
          )}

          <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
            <Btn kind="ink" onClick={() => void share()} disabled={sharing} style={{ flex: 1 }}>
              {sharing ? "Drawing it…" : "Share the card"}
            </Btn>
            {onSeeMonth && (
              <Btn
                onClick={() => {
                  onClose();
                  onSeeMonth();
                }}
              >
                {c.held ? `See ${c.name}` : "See where it went"}
              </Btn>
            )}
          </div>
          <Btn onClick={onClose} style={{ width: "100%", marginTop: 10 }}>
            Done
          </Btn>
          {shareSaid && (
            <p role="status" style={{ margin: "10px 0 0", fontSize: 13, textAlign: "center", color: "var(--ink-3)" }}>
              {shareSaid}
            </p>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
