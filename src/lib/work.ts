import { subMoney, sumMoney } from "@/lib/money";
import type { Ledger, Payment } from "@/types";

/**
 * The arithmetic behind the Work page.
 *
 * Every date here is a calendar day, and is read as one. The old screens
 * passed "2026-12-08" to `new Date()`, which reads it as midnight UTC: in
 * India that is 05:30, so a payment logged before dawn defaulted to the day
 * before, and west of Greenwich a ledger turned overdue on the evening
 * *before* it was due. A day is taken from the first ten characters — the
 * server sends the same day back as an ISO timestamp — and built in local
 * time.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 86_400_000;

/** "2026-12-08" (or "2026-12-08T00:00:00.000Z") as local midnight on that day. */
export function localDay(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Today, or any local date, as "YYYY-MM-DD". */
export function isoDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function midnight(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole days from `now` to the day `iso` names: 0 today, negative once past. */
export function daysUntil(iso: string, now: Date = new Date()): number | null {
  const d = localDay(iso);
  return d ? Math.round((midnight(d) - midnight(now)) / DAY) : null;
}

export function shortDay(iso: string, now: Date = new Date()): string {
  const d = localDay(iso);
  if (!d) return "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

export type Due =
  | { kind: "none" }
  | { kind: "paid" }
  | { kind: "late"; days: number }
  | { kind: "today" }
  | { kind: "soon"; days: number }
  | { kind: "later"; days: number };

/**
 * Where a ledger stands against its due date. Late only once the due day
 * has ended — on the day itself it is "due today", which is a different
 * thing to say to someone.
 */
export function dueState(ledger: Pick<Ledger, "dueDate" | "expectedAmount">, received: number, now: Date = new Date()): Due {
  if (received >= ledger.expectedAmount) return { kind: "paid" };
  if (!ledger.dueDate) return { kind: "none" };
  const days = daysUntil(ledger.dueDate, now);
  if (days === null) return { kind: "none" };
  if (days < 0) return { kind: "late", days: -days };
  if (days === 0) return { kind: "today" };
  return days <= 7 ? { kind: "soon", days } : { kind: "later", days };
}

export function dueLabel(due: Due, dueDate: string | undefined, now: Date = new Date()): string {
  switch (due.kind) {
    case "paid":
      return "Paid in full";
    case "none":
      return "No due date";
    case "late":
      return due.days === 1 ? "1 day late" : `${due.days} days late`;
    case "today":
      return "Due today";
    case "soon":
      return due.days === 1 ? "Due tomorrow" : `Due in ${due.days} days`;
    case "later":
      return `Due ${shortDay(dueDate ?? "", now)}`;
  }
}

export interface WorkSummary {
  /** What open ledgers still have to come in. Never negative per ledger. */
  owed: number;
  open: Ledger[];
  late: Ledger[];
  /** Paid in full but not yet closed: not owed, and not done either. */
  ready: Ledger[];
  settled: Ledger[];
  received: Record<string, number>;
  /** Last six months, oldest first, by the day each payment was dated. */
  months: { key: string; label: string; total: number }[];
  thisMonth: number;
}

export function summarise(ledgers: readonly Ledger[], payments: readonly Payment[], now: Date = new Date()): WorkSummary {
  const live = new Set(ledgers.map((l) => l.id));
  const byLedger: Record<string, number[]> = {};
  for (const p of payments) {
    if (!live.has(p.ledgerId)) continue; // a deleted ledger's leftovers count for nothing
    (byLedger[p.ledgerId] ??= []).push(p.amount);
  }
  const received: Record<string, number> = {};
  for (const l of ledgers) received[l.id] = sumMoney(byLedger[l.id] ?? []);

  const active = ledgers.filter((l) => l.status === "active");
  const state = (l: Ledger) => dueState(l, received[l.id], now).kind;
  const ready = active.filter((l) => state(l) === "paid");
  const late = active.filter((l) => state(l) === "late");
  const open = active.filter((l) => state(l) !== "paid" && state(l) !== "late");
  const settled = ledgers.filter((l) => l.status !== "active");

  const owed = sumMoney(active.map((l) => Math.max(0, subMoney(l.expectedAmount, received[l.id]))));

  const months: WorkSummary["months"] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: MONTHS[d.getMonth()], total: 0 });
  }
  const index = new Map(months.map((m, i) => [m.key, i]));
  const buckets: number[][] = months.map(() => []);
  for (const p of payments) {
    if (!live.has(p.ledgerId)) continue;
    const i = index.get(p.date.slice(0, 7));
    if (i !== undefined) buckets[i].push(p.amount);
  }
  months.forEach((m, i) => (m.total = sumMoney(buckets[i])));

  return { owed, open, late, ready, settled, received, months, thisMonth: months[5].total };
}

/** Late ones, latest first; then by due date, undated last; then newest. */
export function byUrgency(ledgers: readonly Ledger[], now: Date = new Date()): Ledger[] {
  return [...ledgers].sort((a, b) => {
    const da = a.dueDate ? daysUntil(a.dueDate, now) ?? Infinity : Infinity;
    const db = b.dueDate ? daysUntil(b.dueDate, now) ?? Infinity : Infinity;
    return da - db || b.createdAt - a.createdAt;
  });
}

/** "Bank transfer" for "bank_transfer", and so on. */
export const METHOD_LABEL: Record<string, string> = {
  upi: "UPI",
  bank_transfer: "Bank",
  cash: "Cash",
  cheque: "Cheque",
  other: "Other",
};
