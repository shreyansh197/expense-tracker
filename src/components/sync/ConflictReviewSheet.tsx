"use client";

import { useEffect, useState, useCallback } from "react";
import { Sheet } from "@/components/you/parts";
import { useCurrency } from "@/hooks/useCurrency";
import {
  getPendingMoneyConflicts,
  onMoneyConflictsChange,
  resolveMoneyConflict,
  type ConflictChoice,
  type ConflictEntity,
  type MoneyConflict,
} from "@/lib/syncEngine";
import "@/components/paper/paper.css";

/** Human-readable label for each conflicting entity. */
const ENTITY_LABEL: Record<ConflictEntity, string> = {
  expense: "spend",
  ledger: "ledger",
  payment: "payment",
};

/** Human-readable label for each contested money field. */
const FIELD_LABEL: Record<string, string> = {
  amount: "Amount",
  expectedAmount: "Expected amount",
};

function fieldLabel(field: string): string {
  return FIELD_LABEL[field] ?? "Amount";
}

/** How long the chosen slip holds its stamp before the next conflict. */
const STAMP_MS = 520;

/**
 * Two phones, two amounts: pick the one that is right.
 *
 * The sync engine never silently overwrites a money field (T-2.3.1); when two
 * devices edit the same `amount`/`expectedAmount` it keeps the local value
 * and registers a pending {@link MoneyConflict}. This sheet surfaces them one
 * at a time as two receipts side by side — this phone's and the other's —
 * and you tap the right one. It takes a stamp, and the next one comes up.
 *
 * Money is a scalar, so there is no merge: the choice is explicit and the
 * sheet cannot be dismissed without making it (no close, no Escape).
 */
export function ConflictReviewSheet() {
  const { formatCurrency } = useCurrency();
  const [conflicts, setConflicts] = useState<MoneyConflict[]>([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<ConflictChoice | null>(null);

  useEffect(() => {
    setConflicts(getPendingMoneyConflicts());
    return onMoneyConflictsChange(setConflicts);
  }, []);

  const current = conflicts[0];

  const handleResolve = useCallback(
    async (choice: ConflictChoice) => {
      if (!current || busy) return;
      setBusy(true);
      setPicked(choice);
      try {
        await new Promise((r) => setTimeout(r, STAMP_MS));
        await resolveMoneyConflict(current.key, choice);
      } finally {
        setPicked(null);
        setBusy(false);
      }
    },
    [current, busy],
  );

  if (!current) return null;

  const total = conflicts.length;
  const entity = ENTITY_LABEL[current.entity];
  const label = fieldLabel(current.field);

  const slip = (choice: ConflictChoice, who: string, value: number, onPick: () => void) => (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      aria-label={`Keep ${who.toLowerCase()}'s ${label.toLowerCase()}, ${formatCurrency(value)}`}
      className="es-press"
      style={{
        position: "relative",
        minHeight: 112, // well past the 48px target: the whole slip is the button
        padding: "14px 14px 18px",
        borderRadius: 14,
        border: picked === choice ? "2px solid var(--ink)" : "1px solid var(--edge)",
        background: "var(--card)",
        color: "var(--ink)",
        textAlign: "left",
        font: "inherit",
        cursor: busy ? "default" : "pointer",
        opacity: picked && picked !== choice ? 0.45 : 1,
        transition: "opacity .25s, border-color .2s",
      }}
    >
      <span className="es-mono" style={{ display: "block", fontSize: 10.5, letterSpacing: "1.6px", color: "var(--ink-3)" }}>
        {who.toUpperCase()}
      </span>
      <span className="es-mono" style={{ display: "block", marginTop: 10, fontSize: 21, fontWeight: 600, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" }}>
        {choice === "mine" ? formatCurrency(current.localValue) : formatCurrency(current.serverValue)}
      </span>
      <span style={{ display: "block", marginTop: 8, fontSize: 12, color: "var(--ink-3)" }}>Tap to keep</span>
      {picked === choice && (
        <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="es-art-stamp" style={{ position: "absolute", right: 8, bottom: 8, transformOrigin: "22px 22px" }}>
          <circle cx="22" cy="22" r="17" stroke="var(--ok)" strokeWidth="2.6" />
          <path className="es-art-draw" d="M14 22.5l5.5 5.5 11-12" stroke="var(--ok)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
        </svg>
      )}
    </button>
  );

  return (
    <Sheet
      open={total > 0}
      // Money conflicts must be resolved explicitly, not dismissed.
      onClose={() => {}}
      dismissible={false}
      title={`Which ${label.toLowerCase()} is right?`}
    >
      <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.5, color: "var(--ink-3)" }}>
        This {entity} was changed on another phone too. Nothing changes until you pick one.
      </p>
      {total > 1 && (
        <p className="es-mono" style={{ margin: "10px 0 0", fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
          1 OF {total}
        </p>
      )}
      <div role="group" aria-label={`${label} comparison`} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 16 }}>
        {slip("mine", "This device", current.localValue, () => handleResolve("mine"))}
        {slip("theirs", "Other device", current.serverValue, () => handleResolve("theirs"))}
      </div>
      <p style={{ margin: "14px 0 2px", fontSize: 12, color: "var(--ink-3)", textAlign: "center" }}>
        The one you don&apos;t pick is replaced on both phones.
      </p>
    </Sheet>
  );
}
