"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { subMoney, sumMoney } from "@/lib/money";
import { dueLabel, dueState, shortDay } from "@/lib/work";
import type { Ledger } from "@/types";
import { Stamp } from "@/components/paper/Stamp";
import { LedgerScreen } from "./LedgerScreen";

interface WorkBoardProps {
  owed: number;
  thisMonth: number;
  nextDue: string | null;
  late: Ledger[];
  open: Ledger[];
  ready: Ledger[];
  settled: Ledger[];
  received: Record<string, number>;
  formatCurrency: (n: number) => string;
  onNew: () => void;
  onSettle: (l: Ledger) => void;
  said: React.ReactNode;
}

/** A hand-placed look: every card a little off square, never the same way twice in a row. */
const TILTS = [-1, 1.2, -1.4, 0.8, 1.5, -0.6];

/**
 * Work with an iPad's room: the board.
 *
 * Every ledger is a card in the column for its state — Open, Late, Paid
 * in full — with the settled ones as a pile at the end, so the whole book
 * is visible at once and nothing hides behind a scroll. Each card's
 * button moves it along: an unpaid one opens the payment sheet (a payment
 * that covers it carries it to Paid in full on its own), a paid one is
 * settled in place. Tapping a card's name slides the full ledger in from
 * the right, over the board, so you never lose your place.
 */
export function WorkBoard({ owed, thisMonth, nextDue, late, open, ready, settled, received, formatCurrency, onNew, onSettle, said }: WorkBoardProps) {
  const [panel, setPanel] = useState<{ id: string; pay: boolean } | null>(null);
  const [pile, setPile] = useState(false);

  const cols = [
    { key: "open", label: "Open", list: open, tone: "var(--ink-3)", bg: "color-mix(in srgb, var(--ink) 5%, var(--paper))" },
    { key: "late", label: "Late", list: late, tone: "var(--over)", bg: "color-mix(in srgb, var(--over) 12%, var(--paper))" },
    { key: "paid", label: "Paid in full", list: ready, tone: "var(--ok)", bg: "color-mix(in srgb, var(--ok) 12%, var(--paper))" },
  ] as const;

  const settledTotal = sumMoney(settled.map((l) => received[l.id] ?? 0));
  const top = settled[0];

  return (
    <>
      <header style={{ display: "flex", alignItems: "flex-end", gap: 24, padding: "2px 4px 0", flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="es-grp" style={{ color: late.length ? "var(--over)" : undefined }}>
            Owed to you · {open.length + late.length} open{late.length ? ` · ${late.length} late` : ""}
          </span>
          <span className="es-display" style={{ fontSize: 72, lineHeight: 0.9, letterSpacing: "-1.6px" }}>
            {formatCurrency(owed)}
          </span>
        </div>
        <span style={{ fontSize: 13, color: "var(--ink-3)", paddingBottom: 8, lineHeight: 1.45 }}>
          <span className="es-mono" style={{ color: "var(--ink)" }}>
            {formatCurrency(thisMonth)}
          </span>{" "}
          came in
          <br />
          this month{nextDue ? ` · ${nextDue}` : ""}
        </span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="es-btn es-press"
          onClick={onNew}
          style={{ height: 46, padding: "0 18px", borderRadius: 14, background: "var(--ink)", color: "var(--paper)", fontWeight: 600, fontSize: 15 }}
        >
          + New ledger
        </button>
      </header>

      {said}

      <div className="es-board">
        {cols.map((c) => (
          <section key={c.key} aria-label={`${c.label}, ${c.list.length}`} className="es-board-col" style={{ background: c.bg }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "2px 4px" }}>
              <span className="es-grp" style={{ color: c.tone }}>
                {c.label}
              </span>
              <span className="es-mono" style={{ fontSize: 12, color: c.tone }}>
                {c.list.length}
              </span>
            </div>
            {c.list.length === 0 && (
              <p style={{ margin: "4px 4px 0", fontSize: 13, color: "var(--ink-4)" }}>
                {c.key === "late" ? "Nothing late." : c.key === "paid" ? "Nothing waiting to be settled." : "Nothing open."}
              </p>
            )}
            {c.list.map((l, i) => (
              <BoardCard
                key={l.id}
                ledger={l}
                received={received[l.id] ?? 0}
                tilt={TILTS[i % TILTS.length]}
                formatCurrency={formatCurrency}
                onOpen={() => setPanel({ id: l.id, pay: false })}
                onMove={() => (c.key === "paid" ? onSettle(l) : setPanel({ id: l.id, pay: true }))}
                moveLabel={c.key === "paid" ? "Settle" : "Log payment"}
              />
            ))}
          </section>
        ))}

        <section aria-label={`Settled, ${settled.length}`} className="es-board-col es-board-pile">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "2px 4px" }}>
            <span className="es-grp">Settled</span>
            <span className="es-mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>
              {settled.length}
            </span>
          </div>
          {settled.length === 0 ? (
            <p style={{ margin: "4px 4px 0", fontSize: 13, color: "var(--ink-4)" }}>Settled ledgers stack up here.</p>
          ) : !pile ? (
            <>
              <button type="button" className="es-btn es-press" aria-expanded={false} aria-label={`Settled, ${settled.length}. Show them`} onClick={() => setPile(true)} style={{ position: "relative", height: 150, marginTop: 4, textAlign: "left" }}>
                {settled.length > 2 && <span className="es-board-card" aria-hidden="true" style={{ position: "absolute", inset: "16px 10px auto 10px", height: 110, transform: "rotate(-4deg)", opacity: 0.7 }} />}
                {settled.length > 1 && <span className="es-board-card" aria-hidden="true" style={{ position: "absolute", inset: "8px 6px auto 6px", height: 110, transform: "rotate(3deg)", opacity: 0.85 }} />}
                <span className="es-board-card" style={{ position: "absolute", inset: "0 0 auto 0", height: 118, boxSizing: "border-box" }}>
                  <span className="es-grp" style={{ fontSize: 10 }}>
                    {top.status === "cancelled" ? "Called off" : "Settled"}
                  </span>
                  <span className="es-display" style={{ fontSize: 19, lineHeight: 1.05, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {top.name}
                  </span>
                  <span className="es-mono" style={{ fontSize: 15, color: top.status === "cancelled" ? "var(--ink-3)" : "var(--ok)" }}>
                    {formatCurrency(received[top.id] ?? 0)} · {top.status === "cancelled" ? "received" : "paid"}
                  </span>
                </span>
              </button>
              <span style={{ fontSize: 12.5, color: "var(--ink-3)", padding: "0 4px", lineHeight: 1.45 }}>
                {settled.length} settled · {formatCurrency(settledTotal)} received. Tap the pile to look back.
              </span>
            </>
          ) : (
            <>
              {settled.map((l) => (
                <button key={l.id} type="button" className="es-btn es-press es-board-card" onClick={() => setPanel({ id: l.id, pay: false })} style={{ textAlign: "left", padding: "14px 16px", gap: 4 }}>
                  <span className="es-grp" style={{ fontSize: 10 }}>
                    {l.status === "cancelled" ? "Called off" : "Settled"}
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 650 }}>{l.name}</span>
                  <span className="es-mono" style={{ fontSize: 13, color: "var(--ink-3)" }}>
                    {formatCurrency(received[l.id] ?? 0)} received
                  </span>
                </button>
              ))}
              <button type="button" className="es-btn" aria-expanded={true} onClick={() => setPile(false)} style={{ fontSize: 13, fontWeight: 600, textDecoration: "underline", padding: "0 4px", alignSelf: "flex-start" }}>
                Stack them again
              </button>
            </>
          )}
        </section>
      </div>

      {panel && <LedgerPanel id={panel.id} pay={panel.pay} onClose={() => setPanel(null)} />}
    </>
  );
}

function BoardCard({
  ledger,
  received,
  tilt,
  formatCurrency,
  onOpen,
  onMove,
  moveLabel,
}: {
  ledger: Ledger;
  received: number;
  tilt: number;
  formatCurrency: (n: number) => string;
  onOpen: () => void;
  onMove: () => void;
  moveLabel: string;
}) {
  const due = dueState(ledger, received);
  const paid = due.kind === "paid";
  const late = due.kind === "late";
  const left = Math.max(0, subMoney(ledger.expectedAmount, received));
  const pct = ledger.expectedAmount > 0 ? Math.min(100, (100 * received) / ledger.expectedAmount) : 0;
  const kicker = late && ledger.dueDate ? `Was due ${shortDay(ledger.dueDate)}` : paid ? "All received" : dueLabel(due, ledger.dueDate);
  return (
    <article className="es-board-card" style={{ transform: `rotate(${tilt}deg)` }}>
      <span className="es-board-tape" aria-hidden="true" />
      <span className="es-grp" style={{ fontSize: 10, color: late ? "var(--over)" : undefined }}>
        {kicker}
      </span>
      <h3 style={{ margin: 0 }}>
        <button type="button" className="es-btn es-display" onClick={onOpen} style={{ fontSize: 21, lineHeight: 1.05, textAlign: "left", color: "inherit" }}>
          {ledger.name}
        </button>
      </h3>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <span className="es-mono" style={{ fontSize: 17, fontWeight: 600, color: late ? "var(--over)" : "var(--ink)" }}>
          {formatCurrency(paid ? received : left)}
        </span>
        <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
          {paid ? "received" : `of ${formatCurrency(ledger.expectedAmount)}`}
        </span>
      </div>
      <div aria-hidden="true" style={{ height: 5, borderRadius: 3, background: "var(--rule-2)" }}>
        <div style={{ height: 5, borderRadius: 3, width: `${pct}%`, background: late ? "var(--over)" : paid ? "var(--ok)" : "var(--ink)" }} />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 2 }}>
        {late && due.kind === "late" ? (
          <Stamp kind="box" tilt={-5} size={11} style={{ color: "var(--over)" }}>
            {due.days} {due.days === 1 ? "DAY" : "DAYS"} LATE
          </Stamp>
        ) : paid ? (
          <Stamp kind="box" tilt={-5} size={11} style={{ color: "var(--ok)" }}>
            PAID
          </Stamp>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="es-btn es-press"
          onClick={onMove}
          aria-label={paid ? `Settle ${ledger.name}` : `Log a payment for ${ledger.name}`}
          style={{ height: 32, padding: "0 12px", borderRadius: 10, border: "1px solid var(--edge)", fontSize: 12.5, fontWeight: 600 }}
        >
          {moveLabel} →
        </button>
      </div>
    </article>
  );
}

/**
 * The full ledger, slid in from the right over the board. Escape, the
 * close button or a tap on the board behind it puts it away, and focus
 * goes back to where it came from.
 */
function LedgerPanel({ id, pay, onClose }: { id: string; pay: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  const shut = () => {
    if (leaving) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return close.current();
    setLeaving(true);
    setTimeout(() => close.current(), 240);
  };

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => back?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A sheet open inside the ledger closes first, on its own.
      if (e.key === "Escape" && !document.querySelector(".es-sheet-panel")) shut();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Into the body: the page it opens over slides in on a transform, and a
  // fixed panel inside a transformed box is pinned to that box, not the
  // screen.
  return createPortal(
    <div className="es-tokens">
      <div className="es-scrim es-slide-scrim" data-leaving={leaving ? "" : undefined} onClick={shut} aria-hidden="true" />
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Ledger" tabIndex={-1} className="es-slide-panel" data-leaving={leaving ? "" : undefined}>
        <LedgerScreen id={id} startPay={pay} onClose={shut} />
      </div>
    </div>,
    document.body,
  );
}
