"use client";

import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/db";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { lostCategories, lostRecurring } from "@/lib/settingsRecovery";
import { FREQUENCY_LABEL } from "@/lib/recurring";
import type { Expense } from "@/types";
import { Btn, Group, Note } from "./parts";

const DISMISSED_KEY = "expenstream-recovery-dismissed";

function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/**
 * Deleting something on purpose: its past entries still point at it, so
 * without this the offer below would put it straight back on the list.
 */
export function forgetFromRecovery(kind: "recurring" | "categories", id: string) {
  const next = readDismissed();
  next.add(`${kind}:${id}`);
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next]));
  } catch {
    /* ignore */
  }
}

/** Every entry in the workspace, deleted ones aside — what the recovery reads from. */
function useAllEntries(): Expense[] | null {
  const [rows, setRows] = useState<Expense[] | null>(null);
  useEffect(() => {
    const wid = getActiveWorkspaceId();
    if (!wid) return;
    let alive = true;
    db.expenses
      .where("workspaceId")
      .equals(wid)
      .toArray()
      .then((r) => alive && setRows(r as unknown as Expense[]))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, []);
  return rows;
}

/**
 * Recurring payments or categories your entries still use but your settings
 * have lost — offered back, one at a time or all together. Shows nothing when
 * nothing is missing; "Not these" hides what is listed for good, for when a
 * rule or category was removed on purpose.
 */
export function RecoveryOffer({ kind }: { kind: "recurring" | "categories" }) {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const entries = useAllEntries();
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed());

  const found = useMemo(() => {
    if (!entries) return [];
    const list =
      kind === "recurring"
        ? lostRecurring(entries, settings.recurringExpenses ?? []).map((r) => ({
            id: r.id,
            label: r.remark || "A recurring payment",
            sub: `${formatCurrency(r.amount)} · ${FREQUENCY_LABEL[r.frequency]}, on the ${r.day}${r.active ? "" : " · paused"}`,
            rule: r,
          }))
        : lostCategories(entries, settings.customCategories ?? []).map((c) => ({
            id: c.id,
            label: c.label,
            sub: "Used by your entries",
            category: c,
          }));
    return list.filter((x) => !dismissed.has(`${kind}:${x.id}`));
  }, [entries, kind, settings.recurringExpenses, settings.customCategories, dismissed, formatCurrency]);

  if (found.length === 0) return null;

  const bringBack = (ids: string[]) => {
    const picked = found.filter((f) => ids.includes(f.id));
    if (kind === "recurring") {
      const rules = picked.map((p) => ("rule" in p ? p.rule : null)).filter((r): r is NonNullable<typeof r> => r !== null);
      void updateSettings({ recurringExpenses: [...(settings.recurringExpenses ?? []), ...rules] });
    } else {
      const cats = picked.map((p) => ("category" in p ? p.category : null)).filter((c): c is NonNullable<typeof c> => c !== null);
      const ids2 = cats.map((c) => c.id).filter((id) => !settings.categories.includes(id));
      void updateSettings({
        customCategories: [...(settings.customCategories ?? []), ...cats],
        categories: [...settings.categories, ...ids2],
      });
    }
  };

  const notThese = () => {
    const next = new Set(dismissed);
    for (const f of found) next.add(`${kind}:${f.id}`);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next]));
    } catch {
      /* ignore */
    }
    setDismissed(next);
  };

  const noun = kind === "recurring" ? (found.length === 1 ? "recurring payment" : "recurring payments") : found.length === 1 ? "category" : "categories";
  return (
    <Group label="Found in your entries" aside={String(found.length)}>
      <Note style={{ margin: "4px 0 6px" }}>
        {found.length === 1 ? "This" : "These"} {noun} {found.length === 1 ? "is" : "are"} still used by your entries but missing here.
        {kind === "categories" ? " Names come back from your entries; colours are new." : ""}
      </Note>
      {found.map((f) => (
        <div key={f.id} className="es-srow" style={{ gap: 10, padding: "8px 0" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.label}</span>
            <span style={{ display: "block", fontSize: 11.5, marginTop: 1, color: "var(--ink-3)" }}>{f.sub}</span>
          </span>
          <Btn small label={`Bring back ${f.label}`} onClick={() => bringBack([f.id])}>
            Bring back
          </Btn>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, padding: "10px 0 4px" }}>
        {found.length > 1 && (
          <Btn kind="ink" onClick={() => bringBack(found.map((f) => f.id))} style={{ flex: 1 }}>
            Bring all {found.length} back
          </Btn>
        )}
        <Btn onClick={notThese} style={{ flex: found.length > 1 ? undefined : 1 }}>
          Not these
        </Btn>
      </div>
    </Group>
  );
}
