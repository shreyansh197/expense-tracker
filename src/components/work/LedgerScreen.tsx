"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLedgers } from "@/hooks/useLedgers";
import { usePayments } from "@/hooks/usePayments";
import { useCurrency } from "@/hooks/useCurrency";
import { usePageTitle } from "@/hooks/usePageTitle";
import { subMoney } from "@/lib/money";
import { dueLabel, dueState, METHOD_LABEL, shortDay } from "@/lib/work";
import type { Payment } from "@/types";
import { Stamp } from "@/components/paper/Stamp";
import { SubScreen } from "@/components/you/SubScreen";
import { ActionRow, Btn, Group, Note, Pill, Said, Sheet, SheetActions, Slip } from "@/components/you/parts";
import { LedgerFormSheet, PaymentFormSheet } from "./WorkForms";

type Open = { kind: "pay" } | { kind: "payment"; payment: Payment } | { kind: "edit" } | { kind: "delete" };

/**
 * One ledger: what is still to come, a line for how much of it is in, and
 * the button for the thing you came to do — log a payment.
 *
 * When the last of it arrives, a PAID IN FULL stamp lands on the slip and
 * offers to settle the ledger. That is the one moment on this page worth a
 * flourish; the old screen marked it with a green banner and a question.
 */
export function LedgerScreen({ id, onClose, startPay = false }: { id: string; onClose?: () => void; startPay?: boolean }) {
  const router = useRouter();
  const { formatCurrency } = useCurrency();
  const { ledgers, updateLedger, deleteLedger } = useLedgers();
  const { payments, totalReceived, addPayment, updatePayment, deletePayment } = usePayments(id);
  const ledger = ledgers.find((l) => l.id === id);
  usePageTitle(ledger?.name ?? "Work");

  // "Log a payment" on a Work slip lands here with ?pay=1: the sheet starts
  // open, and the flag is dropped from the address so a refresh or Back
  // doesn't open it again.
  const [open, setOpen] = useState<Open | null>(() =>
    startPay || (typeof window !== "undefined" && new URL(window.location.href).searchParams.get("pay") === "1") ? { kind: "pay" } : null,
  );
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("pay") !== "1") return;
    url.searchParams.delete("pay");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const [said, setSaid] = useState<string | null>(null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(t);
  }, []);

  if (!ledger) {
    return (
      <SubScreen title="Work" back="/business" backLabel="Back to Work" onClose={onClose}>
        <Note style={{ padding: "0 4px" }}>{ledgers.length ? "This ledger is not here any more." : "Loading…"}</Note>
      </SubScreen>
    );
  }

  const left = Math.max(0, subMoney(ledger.expectedAmount, totalReceived));
  const pct = ledger.expectedAmount > 0 ? Math.min(100, (100 * totalReceived) / ledger.expectedAmount) : 0;
  const due = dueState(ledger, totalReceived);
  const active = ledger.status === "active";
  const paidUp = left === 0;
  const late = active && due.kind === "late";

  const done = (text: string) => {
    setOpen(null);
    setSaid(text);
  };

  const status = active ? (late ? dueLabel(due, ledger.dueDate) : paidUp ? "Paid in full" : dueLabel(due, ledger.dueDate)) : ledger.status === "completed" ? "Settled" : "Called off";

  return (
    <SubScreen title={ledger.name} back="/business" backLabel="Back to Work" onClose={onClose}>
      <Slip pad="16px 16px 18px">
        <div style={{ position: "relative" }}>
          <p className="es-grp" style={{ margin: 0, color: late ? "var(--over)" : undefined }}>
            {status}
          </p>
          <p className="es-display" style={{ fontSize: 40, lineHeight: 1.05, margin: "6px 0 0" }}>
            {paidUp ? formatCurrency(totalReceived) : formatCurrency(left)}
          </p>
          <p style={{ fontSize: 12.5, color: "var(--ink-3)", margin: "4px 0 0" }}>
            {paidUp ? "all in" : "still to come"} ·{" "}
            <span className="es-mono" style={{ color: "var(--ink-2)" }}>
              {formatCurrency(totalReceived)}
            </span>{" "}
            of {formatCurrency(ledger.expectedAmount)} in
          </p>
          {paidUp && totalReceived > 0 && (
            <div style={{ position: "absolute", right: -4, top: 4 }}>
              <Stamp kind="double" tilt={-8} delay={0.35} size={13}>
                PAID IN FULL
              </Stamp>
            </div>
          )}
        </div>

        <div style={{ height: 6, borderRadius: 3, background: "var(--rule-2)", marginTop: 16, overflow: "hidden" }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Received so far">
          <div style={{ height: 6, borderRadius: 3, width: filled ? `${pct}%` : 0, background: late ? "var(--over)" : "var(--ink)", transition: "width .9s cubic-bezier(.22,1,.36,1) .15s" }} />
        </div>

        {active && !paidUp && (
          <Btn kind="ink" onClick={() => setOpen({ kind: "pay" })} style={{ width: "100%", marginTop: 16 }}>
            Log a payment
          </Btn>
        )}
        {active && paidUp && (
          <Btn
            kind="ink"
            onClick={async () => {
              await updateLedger(ledger.id, { status: "completed" });
              setSaid(`${ledger.name} is settled.`);
            }}
            style={{ width: "100%", marginTop: 16 }}
          >
            Mark it settled
          </Btn>
        )}
      </Slip>

      {said && <Said tone="ok">{said}</Said>}

      <Group label="Payments" aside={payments.length ? String(payments.length) : undefined}>
        {payments.length === 0 && <div className="es-srow" style={{ fontSize: 13, color: "var(--ink-4)" }}>Nothing in yet</div>}
        {payments.map((p) => (
          <button key={p.id} type="button" className="es-srow" onClick={() => setOpen({ kind: "payment", payment: p })} style={{ padding: "10px 0" }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14.5 }}>{shortDay(p.date)}</span>
              <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-3)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {[p.method ? METHOD_LABEL[p.method] : null, p.reference].filter(Boolean).join(" · ") || "—"}
              </span>
            </span>
            <span className="es-mono" style={{ fontSize: 14.5 }}>
              +{formatCurrency(p.amount)}
            </span>
          </button>
        ))}
        {!active || paidUp ? null : (
          <button type="button" className="es-srow" onClick={() => setOpen({ kind: "pay" })} style={{ gap: 11 }}>
            <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, border: "1.5px dashed var(--ink-4)", display: "grid", placeItems: "center", flex: "none" }}>
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 1.5v9M1.5 6h9" />
              </svg>
            </span>
            <span style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>Log a payment</span>
          </button>
        )}
      </Group>

      {(ledger.tags.length > 0 || ledger.notes) && (
        <Group label="Details">
          {ledger.tags.length > 0 && (
            <div className="es-srow" style={{ gap: 6, flexWrap: "wrap", padding: "10px 0" }}>
              {ledger.tags.map((t) => (
                <Pill key={t} on={false}>
                  {t.toUpperCase()}
                </Pill>
              ))}
            </div>
          )}
          {ledger.notes && (
            <div className="es-srow" style={{ padding: "10px 0" }}>
              <span style={{ fontSize: 13.5, color: "var(--ink-2)", whiteSpace: "pre-wrap" }}>{ledger.notes}</span>
            </div>
          )}
        </Group>
      )}

      <Group>
        <ActionRow label="Edit details" sub="Name, amount, due date, tags" onClick={() => setOpen({ kind: "edit" })} />
        {active ? (
          <>
            {!paidUp && (
              <ActionRow
                arrow={false}
                label="Mark settled"
                sub="Close it, whatever came in"
                onClick={async () => {
                  await updateLedger(ledger.id, { status: "completed" });
                  setSaid(`${ledger.name} is settled.`);
                }}
              />
            )}
            <ActionRow
              arrow={false}
              label="Call it off"
              sub="Stops counting it as owed"
              onClick={async () => {
                await updateLedger(ledger.id, { status: "cancelled" });
                setSaid(`${ledger.name} is called off.`);
              }}
            />
          </>
        ) : (
          <ActionRow
            arrow={false}
            label="Reopen"
            sub="Count it as owed again"
            onClick={async () => {
              await updateLedger(ledger.id, { status: "active" });
              setSaid(`${ledger.name} is open again.`);
            }}
          />
        )}
        <ActionRow tone="danger" arrow={false} label="Delete ledger" onClick={() => setOpen({ kind: "delete" })} />
      </Group>

      <Sheet open={open?.kind === "pay" || open?.kind === "payment"} onClose={() => setOpen(null)} title={open?.kind === "payment" ? "Payment" : "Log a payment"}>
        {(open?.kind === "pay" || open?.kind === "payment") && (
          <PaymentFormSheet
            // A new payment starts at what is left. Opened straight from a
            // slip (?pay=1, or the iPad board), the payments may still be
            // reading; keyed on the total, it re-seeds the moment they land.
            key={open.kind === "payment" ? open.payment.id : `new-${totalReceived}`}
            ledger={ledger}
            received={open.kind === "payment" ? subMoney(totalReceived, open.payment.amount) : totalReceived}
            payment={open.kind === "payment" ? open.payment : null}
            onCancel={() => setOpen(null)}
            onSave={async (input) => {
              if (open.kind === "payment") {
                await updatePayment(open.payment.id, input);
                done("Payment saved.");
              } else {
                await addPayment(input);
                done(`${formatCurrency(input.amount)} logged.`);
              }
            }}
            onDelete={
              open.kind === "payment"
                ? async () => {
                    await deletePayment(open.payment.id);
                    done("Payment removed.");
                  }
                : undefined
            }
          />
        )}
      </Sheet>

      <Sheet open={open?.kind === "edit"} onClose={() => setOpen(null)} title="Edit details">
        {open?.kind === "edit" && (
          <LedgerFormSheet
            ledger={ledger}
            onCancel={() => setOpen(null)}
            onSave={async (input) => {
              await updateLedger(ledger.id, input);
              done("Saved.");
            }}
          />
        )}
      </Sheet>

      <Sheet open={open?.kind === "delete"} onClose={() => setOpen(null)} title={`Delete ${ledger.name}?`}>
        <p style={{ fontSize: 14.5, lineHeight: 1.5, margin: "10px 0 0" }}>
          The ledger and its {payments.length} payment{payments.length === 1 ? "" : "s"}. No undo.
        </p>
        <Note>To stop counting it as owed but keep the record, call it off instead.</Note>
        <SheetActions>
          <Btn
            kind="danger"
            style={{ flex: 1 }}
            onClick={async () => {
              // Its payments first. The old screen promised to remove them
              // and removed only the ledger, leaving them behind on this
              // phone and on the server.
              for (const p of payments) await deletePayment(p.id);
              await deleteLedger(ledger.id);
              if (onClose) onClose();
              else router.push("/business");
            }}
          >
            Delete
          </Btn>
          <Btn onClick={() => setOpen(null)}>Cancel</Btn>
        </SheetActions>
      </Sheet>
    </SubScreen>
  );
}
