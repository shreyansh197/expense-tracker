"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLedgers } from "@/hooks/useLedgers";
import { useAllPayments } from "@/hooks/useAllPayments";
import { useCurrency } from "@/hooks/useCurrency";
import { useSettings } from "@/hooks/useSettings";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useUIStore } from "@/stores/uiStore";
import { subMoney } from "@/lib/money";
import { byUrgency, dueLabel, dueState, summarise } from "@/lib/work";
import type { Ledger } from "@/types";
import { HomeDock } from "@/components/home/HomeDock";
import { HomeToast } from "@/components/home/HomeToast";
import { MorphExpenseForm } from "@/components/home/MorphExpenseForm";
import { useQuickAdd } from "@/components/home/useQuickAdd";
import { ActionRow, Btn, Expand, Group, Said, Sheet, Slip } from "@/components/you/parts";
import { LedgerFormSheet } from "./WorkForms";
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

  const [adding, setAdding] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  // The desktop sidebar's "New ledger" still asks through the store.
  const wantsForm = useUIStore((s) => s.showLedgerForm);
  const closeLedgerForm = useUIStore((s) => s.closeLedgerForm);
  useEffect(() => {
    if (!wantsForm) return;
    setAdding(true);
    closeLedgerForm();
  }, [wantsForm, closeLedgerForm]);

  const late = byUrgency(sum.late);
  const open = byUrgency(sum.open);
  const peak = Math.max(1, ...sum.months.map((m) => m.total));
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const shell = (children: React.ReactNode) => (
    <div className="es-home" style={{ minHeight: "100dvh", background: "var(--paper)" }}>
      <div
        className={enter}
        style={{
          width: "100%",
          maxWidth: 430,
          marginInline: "auto",
          boxSizing: "border-box",
          padding: "24px 20px calc(118px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <h1 className="es-display" style={{ fontSize: 28, margin: "0 0 -2px", padding: "0 4px", letterSpacing: "-0.6px" }}>
          Work
        </h1>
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

  return shell(
    <>
      <Slip pad="16px 16px 14px">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <p className="es-grp" style={{ margin: 0 }}>
            Owed to you
          </p>
          <p className="es-grp" style={{ margin: 0, color: late.length ? "var(--over)" : "var(--ink-4)" }}>
            {sum.open.length + sum.late.length} open{late.length ? ` · ${late.length} late` : ""}
          </p>
        </div>
        <p className="es-display" style={{ fontSize: 40, lineHeight: 1.05, margin: "6px 0 0" }}>
          {formatCurrency(sum.owed)}
        </p>

        {/* Six months of what came in. Bars, not a chart: one glance says
            whether this month is a good one, and nothing here needs an axis. */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 54, marginTop: 16 }} aria-label={`Collected this month: ${formatCurrency(sum.thisMonth)}`} role="img">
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
        <p style={{ fontSize: 12, color: "var(--ink-3)", margin: "10px 0 0" }}>
          <span className="es-mono" style={{ color: "var(--ink)" }}>
            {formatCurrency(sum.thisMonth)}
          </span>{" "}
          came in this month
        </p>
      </Slip>

      {sum.ready.length > 0 && (
        <Group label="Paid in full" aside={String(sum.ready.length)}>
          {sum.ready.map((l) => (
            <LedgerRow key={l.id} ledger={l} received={sum.received[l.id]} />
          ))}
          {/* Everything came in; closing them is the only thing left to do,
              so it is one tap here rather than one per ledger. */}
          <ActionRow
            arrow={false}
            label={sum.ready.length === 1 ? "Mark it settled" : `Settle all ${sum.ready.length}`}
            sub="Moves to Settled"
            onClick={async () => {
              for (const l of sum.ready) await updateLedger(l.id, { status: "completed" });
              setSaid(sum.ready.length === 1 ? `${sum.ready[0].name} is settled.` : `${sum.ready.length} ledgers settled.`);
            }}
          />
        </Group>
      )}

      {late.length > 0 && (
        <Group label="Late" aside={String(late.length)}>
          {late.map((l) => (
            <LedgerRow key={l.id} ledger={l} received={sum.received[l.id]} />
          ))}
        </Group>
      )}

      <Group label="Open" aside={open.length ? String(open.length) : undefined}>
        {open.map((l) => (
          <LedgerRow key={l.id} ledger={l} received={sum.received[l.id]} />
        ))}
        <button type="button" className="es-srow" onClick={() => setAdding(true)} style={{ gap: 11 }}>
          <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, border: "1.5px dashed var(--ink-4)", display: "grid", placeItems: "center", flex: "none" }}>
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 1.5v9M1.5 6h9" />
            </svg>
          </span>
          <span style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>New ledger</span>
        </button>
      </Group>

      {said && <Said tone="ok">{said}</Said>}

      {sum.settled.length > 0 && (
        <section>
          <div className="es-set">
            <ActionRow
              label="Settled"
              sub="Paid, or called off"
              value={String(sum.settled.length)}
              expanded={showSettled}
              onClick={() => setShowSettled((v) => !v)}
            />
          </div>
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
          <span style={{ display: "block", fontSize: 11.5, marginTop: 2, color: late ? "var(--over)" : "var(--ink-3)" }}>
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
