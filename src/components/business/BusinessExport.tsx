"use client";

import { useState } from "react";
import { Download, FileDown } from "lucide-react";
import type { Ledger, Payment } from "@/types";
import { subMoney } from "@/lib/money";

interface BusinessExportProps {
  ledgers: Ledger[];
  allPayments: Payment[];
  receivedByLedger: Record<string, number>;
}

export function BusinessExport({ ledgers, allPayments, receivedByLedger }: BusinessExportProps) {
  const [open, setOpen] = useState(false);

  const exportCSV = () => {
    // Ledgers sheet
    const ledgerRows = [
      ["Name", "Expected", "Received", "Remaining", "Status", "Due Date", "Tags", "Notes"].join(","),
      ...ledgers.map((l) => {
        const received = receivedByLedger[l.id] || 0;
        return [
          `"${l.name.replace(/"/g, '""')}"`,
          l.expectedAmount,
          received,
          subMoney(l.expectedAmount, received),
          l.status,
          l.dueDate ? new Date(l.dueDate).toISOString().split("T")[0] : "",
          `"${l.tags.join(", ")}"`,
          `"${(l.notes || "").replace(/"/g, '""')}"`,
        ].join(",");
      }),
    ].join("\n");

    // Payments sheet
    const paymentRows = [
      ["Ledger", "Amount", "Date", "Method", "Reference", "Notes"].join(","),
      ...allPayments.map((p) => {
        const ledger = ledgers.find((l) => l.id === p.ledgerId);
        return [
          `"${(ledger?.name || "Unknown").replace(/"/g, '""')}"`,
          p.amount,
          p.date,
          p.method || "",
          `"${(p.reference || "").replace(/"/g, '""')}"`,
          `"${(p.notes || "").replace(/"/g, '""')}"`,
        ].join(",");
      }),
    ].join("\n");

    const csv = `=== LEDGERS ===\n${ledgerRows}\n\n=== PAYMENTS ===\n${paymentRows}`;
    download(csv, "business-export.csv", "text/csv");
  };

  const exportJSON = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      ledgers: ledgers.map((l) => ({
        ...l,
        received: receivedByLedger[l.id] || 0,
        payments: allPayments.filter((p) => p.ledgerId === l.id),
      })),
    };
    download(JSON.stringify(data, null, 2), "business-export.json", "application/json");
  };

  const download = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="relative"
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Export ledgers"
        aria-expanded={open}
        title="Export ledgers"
        className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-ui-full text-xs font-medium transition-colors hover:bg-[var(--surface-secondary)] active:bg-[var(--surface-hover)] sm:px-3"
        style={{ color: 'var(--text-secondary)' }}
      >
        <Download size={19} strokeWidth={1.7} aria-hidden="true" />
        <span className="hidden sm:inline">Export</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[50]" aria-hidden="true" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-full z-[51] mt-1 min-w-[200px] rounded-2xl border p-1.5"
            style={{ background: 'var(--surface-popover)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-lg)' }}
          >
            <button
              type="button"
              onClick={() => { exportCSV(); setOpen(false); }}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-ui-lg px-3 text-sm font-medium transition-colors hover:bg-[var(--surface-secondary)]"
              style={{ color: 'var(--text-primary)' }}
            >
              <FileDown size={15} aria-hidden="true" />
              Export as CSV
            </button>
            <button
              type="button"
              onClick={() => { exportJSON(); setOpen(false); }}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-ui-lg px-3 text-sm font-medium transition-colors hover:bg-[var(--surface-secondary)]"
              style={{ color: 'var(--text-primary)' }}
            >
              <FileDown size={15} aria-hidden="true" />
              Export as JSON
            </button>
          </div>
        </>
      )}
    </div>
  );
}
