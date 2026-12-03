"use client";

import Link from "next/link";
import { Clock, CheckCircle2, XCircle, AlertTriangle, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCurrency } from "@/hooks/useCurrency";
import type { Ledger } from "@/types";

interface LedgerCardProps {
  ledger: Ledger;
  totalReceived: number;
}

export function LedgerCard({ ledger, totalReceived }: LedgerCardProps) {
  const { formatCurrency } = useCurrency();
  const percent = ledger.expectedAmount > 0 ? (totalReceived / ledger.expectedAmount) * 100 : 0;
  const isOverdue =
    ledger.status === "active" &&
    ledger.dueDate &&
    new Date(ledger.dueDate) < new Date() &&
    totalReceived < ledger.expectedAmount;
  const overdueDays = isOverdue && ledger.dueDate
    ? Math.max(1, Math.floor((new Date().getTime() - new Date(ledger.dueDate).getTime()) / 86400000))
    : 0;

  const statusConfig = {
    active: { icon: Clock, label: "Payment pending", color: "text-[var(--biz-pending-text)]" },
    completed: { icon: CheckCircle2, label: "Paid", color: "text-[var(--biz-accent-text)]" },
    cancelled: { icon: XCircle, label: "Cancelled", color: "text-[var(--text-muted)]" },
  };

  const status = statusConfig[ledger.status];
  const StatusIcon = status.icon;

  return (
    <Link href={`/business/${ledger.id}`} className="card-interactive block p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[0.9375rem] font-medium" style={{ color: "var(--text-primary)" }}>
            {ledger.name}
          </h3>
          {/* Status is icon + words; colour only reinforces it */}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {isOverdue ? (
              <span className="inline-flex items-center gap-1 font-medium" style={{ color: "var(--danger-text)" }}>
                <AlertTriangle size={12} aria-hidden="true" />
                {overdueDays}d overdue
              </span>
            ) : (
              <span className={cn("inline-flex items-center gap-1 font-medium", status.color)}>
                <StatusIcon size={12} aria-hidden="true" />
                {status.label}
              </span>
            )}
            {ledger.dueDate && (
              <span>
                Due {new Date(ledger.dueDate).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
              </span>
            )}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.9375rem] font-semibold font-numeric" style={{ color: "var(--text-primary)" }}>
            {formatCurrency(totalReceived)}
          </p>
          <p className="mt-1 text-xs font-numeric" style={{ color: "var(--text-muted)" }}>
            {ledger.expectedAmount > 0 ? `of ${formatCurrency(ledger.expectedAmount)}` : "No target set"}
          </p>
        </div>
        <ChevronRight size={18} className="mt-0.5 shrink-0" style={{ color: "var(--text-tertiary)" }} aria-hidden="true" />
      </div>

      {/* Progress bar */}
      <div className="mt-3.5 flex items-center gap-2.5">
        <div
          className="meter-track h-1.5 flex-1"
          style={{ background: "var(--surface-secondary)" }}
          role="progressbar"
          aria-valuenow={Math.round(Math.min(percent, 100))}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Collection progress"
        >
          <div
            className={cn(
              "meter-fill rounded-full",
              percent >= 100
                ? "bg-biz"
                : isOverdue
                ? "bg-err"
                : "bg-[var(--biz-pending-text)]"
            )}
            style={{ "--fill": Math.min(percent, 100) / 100 } as React.CSSProperties}
          />
        </div>
        <span className="w-9 shrink-0 text-right text-xs font-numeric" style={{ color: "var(--text-muted)" }}>
          {Math.round(percent)}%
        </span>
      </div>

      {/* Tags */}
      {ledger.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {ledger.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded-full px-2 py-0.5 text-xs"
              style={{ background: "var(--surface-secondary)", color: "var(--text-secondary)" }}
            >
              {tag}
            </span>
          ))}
          {ledger.tags.length > 3 && (
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>+{ledger.tags.length - 3}</span>
          )}
        </div>
      )}
    </Link>
  );
}
