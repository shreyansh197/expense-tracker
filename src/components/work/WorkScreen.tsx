"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLedgers } from "@/hooks/useLedgers";
import { useAllPayments } from "@/hooks/useAllPayments";
import { useCurrency } from "@/hooks/useCurrency";
import { useSettings } from "@/hooks/useSettings";
import { usePageTitle } from "@/hooks/usePageTitle";
import { subMoney } from "@/lib/money";
import { byUrgency, dueLabel, dueState, shortDay, summarise } from "@/lib/work";
import type { Ledger } from "@/types";
import { HomeDock } from "@/components/home/HomeDock";
import { HomeToast } from "@/components/home/HomeToast";
import { MorphExpenseForm } from "@/components/home/MorphExpenseForm";
import { useQuickAdd } from "@/components/home/useQuickAdd";
import { Btn, Expand, Said, Sheet, Slip } from "@/components/you/parts";
import { Stamp } from "@/components/paper/Stamp";
import { LedgerFormSheet } from "./WorkForms";
import { WorkBoard } from "./WorkBoard";
import { useShortLandscape, useStandingDock } from "@/hooks/useLayoutTier";
import { usePageEnter } from "@/components/paper/usePageEnter";
import "@/components/paper/paper.css";

/**
 * Work: the second book, for money owed to you.
 *
 * It opens on the one number a freelancer checks — what is still to come —
 * then what is late, then the rest in the order it falls due. The old page
 * led with four tiles, two charts, a tag breakdown, a search box and a row
 * of filters; most of that answered questions nobody brings to it, and the
 * late ones were one filter chip away.
 */
export function WorkScreen() {
  const enter = usePageEnter();
  usePageTitle("Work");
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { ledgers, addLedger, updateLedger } = useLedgers();
  const { payments } = useAllPayments();
  const quick = useQuickAdd();
  const sum = useMemo(() => summarise(ledgers, payments), [ledgers, payments]);

  /** An iPad wide enough for the standing dock: the board. */
  const standing = useStandingDock();
  /** A phone held sideways has the standing dock but no room for the board's
      four tall columns: it keeps the slips, two-up. */
  const short = useShortLandscape();
  const [adding, setAdding] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const late = byUrgency(sum.late);
  const open = byUrgency(sum.open);
  const nextDue = (() => {
    for (const l of open) {
      const d = dueState(l, sum.received[l.id] ?? 0);
      if (d.kind === "today" || d.kind === "soon" || d.kind === "later") return `next ${dueLabel(d, l.dueDate).toLowerCase()}`;
    }
    return null;
  })();
  const peak = Math.max(1, ...sum.months.map((m) => m.total));
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const shell = (children: React.ReactNode, board = false) => (
    <div className="es-home" style={{ minHeight: "100dvh", backgroundColor: "var(--paper)" }}>
      <div
        // In iPad portrait the slips go two-up (paper.css, es-work-list).
        className={board ? enter : `${enter} es-work-list`}
        style={{
          width: "100%",
          // 430 on a phone, wider on an iPad (paper.css, --es-col); the
          // board takes the whole desk.
          maxWidth: board ? 1180 : "var(--es-col, 430px)",
          marginInline: "auto",
          boxSizing: "border-box",
          padding: board ? "26px 40px 30px 8px" : "24px 20px calc(118px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: board ? 20 : 14,
        }}
      >
        {!board && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px", margin: "0 0 -2px" }}>
          <h1 className="es-display" style={{ fontSize: 28, margin: 0, letterSpacing: "-0.6px" }}>
            Work
          </h1>
          {settings.businessMode && ledgers.length > 0 && (
            <button
              type="button"
              className="es-btn es-press"
              onClick={() => setAdding(true)}
              style={{ height: 36, padding: "0 14px", borderRadius: 11, border: "1.5px solid var(--ink)", fontSize: 13.5, fontWeight: 600 }}
            >
              + New ledger
            </button>
          )}
        </div>
        )}
        <div className="es-stagger" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {children}
        </div>
      </div>
      {quick.toast && <HomeToast text={quick.toast.text} color={quick.toast.color} />}
      <HomeDock morphingOrigin={quick.morphingOrigin} onAdd={quick.handleAdd} />
      <MorphExpenseForm
        seed={quick.seed}
        open={quick.open}
        ledger={quick.ledger}
        symbol={quick.symbol}
        formatCurrency={quick.formatCurrency}
        onClose={quick.closeForm}
        onSave={quick.handleSave}
        onDelete={() => {}}
      />
    </div>
  );

  if (!settings.businessMode) {
    return shell(
      <Slip pad="22px 16px 18px">
        <p className="es-display" style={{ fontSize: 24, margin: 0 }}>
          Work is off
        </p>
        <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "6px 0 0" }}>A second book, for money owed to you.</p>
        <Btn kind="ink" onClick={() => void updateSettings({ businessMode: true })} style={{ width: "100%", marginTop: 16 }}>
          Turn it on
        </Btn>
      </Slip>,
    );
  }

  const newLedger = (
    <Sheet open={adding} onClose={() => setAdding(false)} title="New ledger">
      {adding && (
        <LedgerFormSheet
          ledger={null}
          onCancel={() => setAdding(false)}
          onSave={async (input) => {
            await addLedger(input);
            setAdding(false);
            setSaid(`Added ${input.name}.`);
          }}
        />
      )}
    </Sheet>
  );

  if (ledgers.length === 0) {
    return shell(
      <>
        <Slip pad="24px 16px 20px">
          <IOU />
          <p className="es-display" style={{ fontSize: 24, margin: "14px 0 0" }}>
            Nobody owes you yet
          </p>
          <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "6px 0 0" }}>Add a client or project, then log payments as they come in.</p>
          <Btn kind="ink" onClick={() => setAdding(true)} style={{ width: "100%", marginTop: 18 }}>
            Add a ledger
          </Btn>
        </Slip>
        {newLedger}
      </>,
    );
  }

  const settle = async (l: Ledger) => {
    await updateLedger(l.id, { status: "completed" });
    setSaid(`${l.name} is settled.`);
  };

  if (standing && !short) {
    return shell(
      <>
        <WorkBoard
          owed={sum.owed}
          thisMonth={sum.thisMonth}
          nextDue={nextDue}
          late={late}
          open={open}
          ready={sum.ready}
          settled={sum.settled}
          received={sum.received}
          formatCurrency={formatCurrency}
          onNew={() => setAdding(true)}
          onSettle={(l) => void settle(l)}
          said={said ? <Said tone="ok">{said}</Said> : null}
        />
        {newLedger}
      </>,
      true,
    );
  }

  return shell(
    <>
      {/* The one big figure of this screen, on the paper as its header, as
          on You: what is still owed to you. */}
      <div className="es-fade" style={{ padding: "0 4px", margin: "2px 0 4px" }}>
        <p className="es-mono" style={{ margin: 0, fontSize: 12, letterSpacing: 1.5, textTransform: "uppercase", color: "var(--ink-3)" }}>
          Owed to you
        </p>
        <p className="es-display" style={{ margin: "4px 0 0", fontSize: 56, lineHeight: 1, letterSpacing: "-1.6px" }}>
          {formatCurrency(sum.owed)}
        </p>
        <p style={{ margin: "8px 0 0", fontSize: 14.5, lineHeight: 1.4, color: "var(--ink-3)" }}>
          {sum.open.length + sum.late.length} open
          {late.length ? (
            <span style={{ color: "var(--over)" }}>{` · ${late.length} late`}</span>
          ) : null}
          {nextDue ? ` · ${nextDue}` : ""}
        </p>
      </div>

      <Slip pad="14px 16px 14px">
        <p className="es-grp" style={{ margin: 0 }}>
          Came in, last six months
        </p>
        {/* Six months of what came in. Bars, not a chart: one glance says
            whether this month is a good one, and nothing here needs an axis. */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 54, marginTop: 12 }} aria-label={`Collected this month: ${formatCurrency(sum.thisMonth)}`} role="img">
          {sum.months.map((m, i) => {
            const now = i === sum.months.length - 1;
            const h = m.total > 0 ? Math.max(4, (40 * m.total) / peak) : 2;
            return (
              <div key={m.key} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
                <span
                  style={{
                    width: "100%",
                    maxWidth: 18,
                    height: grown ? h : 2,
                    borderRadius: 3,
                    background: now ? "var(--ink)" : m.total > 0 ? "var(--ink-5)" : "var(--rule-2)",
                    transition: `height .7s cubic-bezier(.22,1,.36,1) ${0.15 + i * 0.05}s`,
                  }}
                />
                <span className="es-mono" style={{ fontSize: 11, letterSpacing: ".8px", color: now ? "var(--ink)" : "var(--ink-4)" }}>
                  {m.label.toUpperCase()}
                </span>
              </div>
            );
          })}
        </div>
        <p style={{ fontSize: 13.5, color: "var(--ink-3)", margin: "10px 0 0" }}>
          <span className="es-mono" style={{ color: "var(--ink)" }}>
            {formatCurrency(sum.thisMonth)}
          </span>{" "}
          came in this month
        </p>
      </Slip>

      {/* Every ledger is a slip, most urgent first: what is late, then
          what only needs closing, then what is still to come. Its state is
          stamped on it and its next step is on the slip, so the common
          thing needs no second page. */}
      {late.map((l) => (
        <LedgerSlip key={l.id} ledger={l} received={sum.received[l.id]} />
      ))}
      {sum.ready.map((l) => (
        <LedgerSlip
          key={l.id}
          ledger={l}
          received={sum.received[l.id]}
          onSettle={() => settle(l)}
        />
      ))}
      {open.map((l) => (
        <LedgerSlip key={l.id} ledger={l} received={sum.received[l.id]} />
      ))}

      {said && <Said tone="ok">{said}</Said>}

      {sum.settled.length > 0 && (
        <section>
          <button
            type="button"
            className="es-btn es-settled-pile"
            aria-expanded={showSettled}
            onClick={() => setShowSettled((v) => !v)}
          >
            <span style={{ flex: 1, textAlign: "left" }}>
              <span style={{ display: "block", fontSize: 14.5, fontWeight: 600 }}>Settled</span>
              <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-3)", marginTop: 2 }}>
                {sum.settled.length} · paid, or called off
              </span>
            </span>
            <span className="es-arr" aria-hidden="true" style={{ transform: showSettled ? "rotate(90deg)" : undefined }}>
              →
            </span>
          </button>
          <Expand open={showSettled}>
            <div className="es-set" style={{ marginTop: 8 }}>
              {sum.settled.map((l) => (
                <LedgerRow key={l.id} ledger={l} received={sum.received[l.id]} settled />
              ))}
            </div>
          </Expand>
        </section>
      )}

      {newLedger}
    </>,
  );
}

function LedgerRow({ ledger, received = 0, settled }: { ledger: Ledger; received?: number; settled?: boolean }) {
  const { formatCurrency } = useCurrency();
  const due = dueState(ledger, received);
  const left = Math.max(0, subMoney(ledger.expectedAmount, received));
  const paid = !settled && due.kind === "paid";
  const pct = ledger.expectedAmount > 0 ? Math.min(100, (100 * received) / ledger.expectedAmount) : 0;
  const late = due.kind === "late";
  return (
    <Link href={`/business/${ledger.id}`} className="es-srow" style={{ flexDirection: "column", alignItems: "stretch", gap: 8, padding: "12px 0", opacity: settled ? 0.6 : 1 }}>
      <span style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ledger.name}</span>
          <span style={{ display: "block", fontSize: 12, marginTop: 2, color: late ? "var(--over)" : "var(--ink-3)" }}>
            {settled ? (ledger.status === "cancelled" ? "Called off" : "Settled") : dueLabel(due, ledger.dueDate)}
          </span>
        </span>
        <span style={{ textAlign: "right", flex: "none" }}>
          <span className="es-mono" style={{ display: "block", fontSize: 15, color: late ? "var(--over)" : "var(--ink)" }}>
            {formatCurrency(settled || paid ? received : left)}
          </span>
          <span style={{ display: "block", fontSize: 11, color: "var(--ink-4)", marginTop: 2 }}>
            {settled || paid ? "received" : `of ${formatCurrency(ledger.expectedAmount)}`}
          </span>
        </span>
        <span className="es-arr" aria-hidden="true">
          →
        </span>
      </span>
      {!settled && !paid && (
        <span aria-hidden="true" style={{ display: "block", height: 2, background: "var(--rule-2)", borderRadius: 1 }}>
          <span style={{ display: "block", height: 2, width: `${pct}%`, borderRadius: 1, background: late ? "var(--over)" : "var(--ink-2)", transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
        </span>
      )}
    </Link>
  );
}

/**
 * One ledger as a receipt slip: what state it is in (kicker and stamp),
 * what is still to come, and the one thing to do next, right on it.
 */
function LedgerSlip({ ledger, received = 0, onSettle }: { ledger: Ledger; received?: number; onSettle?: () => void }) {
  const { formatCurrency } = useCurrency();
  const due = dueState(ledger, received);
  const left = Math.max(0, subMoney(ledger.expectedAmount, received));
  const paid = due.kind === "paid";
  const late = due.kind === "late";
  const pct = ledger.expectedAmount > 0 ? Math.min(100, (100 * received) / ledger.expectedAmount) : 0;
  const state = late ? "Late" : paid ? "Paid in full" : "Open";
  const when = late && ledger.dueDate ? `was due ${shortDay(ledger.dueDate)}` : dueLabel(due, ledger.dueDate).toLowerCase();
  return (
    <section className="es-slip-ledger" aria-label={`${ledger.name}, ${state.toLowerCase()}`}>
      <div className="es-perf" />
      <div style={{ background: "var(--card)", padding: "8px 16px 12px", borderRadius: "0 0 6px 6px", display: "flex", flexDirection: "column", gap: 7 }}>
        <Link href={`/business/${ledger.id}`} className="es-btn" style={{ display: "flex", flexDirection: "column", gap: 7, color: "inherit", textDecoration: "none" }}>
          <span className="es-grp" style={{ margin: 0, color: late ? "var(--over)" : "var(--ink-3)" }}>
            {paid ? `${state}` : `${state} · ${when}`}
          </span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ledger.name}</span>
            <span className="es-mono" style={{ fontSize: 15.5, color: late ? "var(--over)" : "var(--ink)" }}>
              {formatCurrency(paid ? received : left)}
            </span>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span aria-hidden="true" style={{ flex: 1, height: 3, background: "var(--rule-2)", borderRadius: 1 }}>
              <span style={{ display: "block", height: 3, width: `${pct}%`, borderRadius: 1, background: late ? "var(--over)" : paid ? "var(--ok)" : "var(--ink-2)", transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
            </span>
            <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-4)" }}>
              {paid ? "all received" : received > 0 ? `${formatCurrency(received)} of ${formatCurrency(ledger.expectedAmount)} in` : "nothing in yet"}
            </span>
          </span>
        </Link>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 8, marginTop: 2, borderTop: "1px dashed var(--rule)" }}>
          {paid && onSettle ? (
            <button type="button" className="es-btn es-slip-act" onClick={onSettle}>
              Mark it settled
            </button>
          ) : (
            <Link href={`/business/${ledger.id}?pay=1`} className="es-btn es-slip-act">
              Log a payment
            </Link>
          )}
          {late && due.kind === "late" && (
            <Stamp kind="box" tilt={-5} size={11} style={{ color: "var(--over)" }}>
              {due.days === 1 ? "1 DAY LATE" : `${due.days} DAYS LATE`}
            </Stamp>
          )}
          {paid && (
            <Stamp kind="box" tilt={-5} size={11} style={{ color: "var(--ok)" }}>
              PAID
            </Stamp>
          )}
        </div>
      </div>
    </section>
  );
}

/** An IOU slip, drawn in ink: the empty state's one picture. */
function IOU() {
  return (
    <svg width="74" height="52" viewBox="0 0 74 52" fill="none" aria-hidden="true">
      <path d="M4 8h66v40H4z" fill="var(--paper)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M4 8l4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
      <text x="13" y="34" fontFamily="var(--font-archivo), sans-serif" fontWeight="800" fontSize="15" fill="var(--ink)">
        IOU
      </text>
      <path d="M46 30h16M46 37h11" stroke="var(--ink-4)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
