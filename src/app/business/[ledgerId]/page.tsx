"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import {
  ArrowLeft,
  PlusCircle,
  Edit3,
  Trash2,
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import { useLedgers } from "@/hooks/useLedgers";
import { usePayments } from "@/hooks/usePayments";
import { LedgerProgressRing } from "@/components/business/LedgerProgressRing";
import { PaymentForm } from "@/components/business/PaymentForm";
import { PaymentList } from "@/components/business/PaymentList";
import { LedgerForm } from "@/components/business/LedgerForm";
import { useCurrency } from "@/hooks/useCurrency";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/Skeleton";
import type { PaymentInput, LedgerInput } from "@/types";
import { subMoney } from "@/lib/money";

export default function LedgerDetailPage() {
  const { formatCurrency } = useCurrency();
  const { confirm } = useConfirm();
  const params = useParams();
  const router = useRouter();
  const ledgerId = params.ledgerId as string;

  const { ledgers, updateLedger, deleteLedger, completeLedger } = useLedgers();
  const { payments, totalReceived, loading, addPayment, deletePayment } = usePayments(ledgerId);

  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);

  const ledger = ledgers.find((l) => l.id === ledgerId);

  if (!ledger) {
    return (
      <AppShell>
        <div className="flex flex-col items-center justify-center gap-4 p-8">
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Ledger not found</p>
          <button
            onClick={() => router.push("/business")}
            className="text-sm" style={{ color: 'var(--biz-accent-text)' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--biz-accent-hover)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--biz-accent-text)'; }}
          >
            Back to Business
          </button>
        </div>
      </AppShell>
    );
  }

  const remaining = subMoney(ledger.expectedAmount, totalReceived);
  const isOverdue =
    ledger.status === "active" &&
    ledger.dueDate &&
    new Date(ledger.dueDate) < new Date() &&
    totalReceived < ledger.expectedAmount;
  const isFullyPaid = totalReceived >= ledger.expectedAmount && ledger.status === "active";

  const handleAddPayment = async (data: PaymentInput) => {
    await addPayment(data);
    setShowPaymentForm(false);
  };

  const handleEdit = async (data: LedgerInput) => {
    await updateLedger(ledger.id, data);
    setShowEditForm(false);
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: "Delete Ledger?",
      message: `This will remove "${ledger.name}" and all its payments. This action cannot be undone.`,
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    await deleteLedger(ledger.id);
    router.push("/business");
  };

  const statusConfig = {
    active: { icon: Clock, label: "Active", color: "text-[var(--biz-pending-text)] bg-[var(--biz-pending-bg)]" },
    completed: { icon: CheckCircle2, label: "Completed", color: "text-[var(--biz-accent-text)] bg-[var(--biz-accent-soft)]" },
    cancelled: { icon: XCircle, label: "Cancelled", color: "text-[var(--text-muted)] bg-[var(--surface-secondary)]" },
  };
  const status = statusConfig[ledger.status];
  const StatusIcon = status.icon;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl xl:max-w-5xl space-y-4 p-4 sm:p-6 lg:p-8">
        {/* Back + Actions */}
        <div className="flex min-h-11 items-center justify-between">
          <button
            onClick={() => router.push("/business")}
            className="-ml-2 flex min-h-11 items-center gap-1 rounded-ui-full pl-1.5 pr-3 text-sm font-medium transition-colors hover:bg-[var(--surface-secondary)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft size={18} aria-hidden="true" />
            Business
          </button>
          <div className="-mr-2.5 flex items-center [&>*+*]:-ml-1">
            <button
              onClick={() => setShowEditForm(!showEditForm)}
              className="flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Edit ledger"
              aria-label="Edit ledger"
            >
              <Edit3 size={19} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              onClick={handleDelete}
              className="flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-err-soft hover:text-err-text"
              style={{ color: 'var(--text-secondary)' }}
              title="Delete ledger"
              aria-label="Delete ledger"
            >
              <Trash2 size={19} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Header Card */}
        <div className="card p-5">
          <div className="flex flex-wrap items-start gap-4">
            <LedgerProgressRing received={totalReceived} expected={ledger.expectedAmount} size={64} strokeWidth={5} withDataTable />
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>{ledger.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", status.color)}>
                  <StatusIcon size={12} />
                  {status.label}
                </span>
                {isOverdue && (
                  <span className="flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>
                    <AlertTriangle size={12} />
                    Overdue
                  </span>
                )}
                {ledger.dueDate && (
                  <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                    Due {new Date(ledger.dueDate).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Amount breakdown */}
          <div className="mt-5 grid grid-cols-3 gap-3 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
            <div className="min-w-0">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Expected</p>
              <p className="mt-1 text-[0.9375rem] font-semibold text-amount font-numeric" style={{ color: 'var(--text-primary)' }}>{formatCurrency(ledger.expectedAmount)}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Received</p>
              <p className="mt-1 text-[0.9375rem] font-semibold text-amount font-numeric" style={{ color: 'var(--biz-accent-text)' }}>{formatCurrency(totalReceived)}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Remaining</p>
              <p className="mt-1 text-[0.9375rem] font-semibold text-amount font-numeric" style={{ color: remaining <= 0 ? 'var(--biz-accent-text)' : 'var(--warning-text)' }}>
                {formatCurrency(Math.max(0, remaining))}
              </p>
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-4">
            <div className="meter-track h-2 w-full" style={{ background: 'var(--surface-secondary)' }}>
              <div
                className={cn(
                  "meter-fill rounded-full",
                  totalReceived >= ledger.expectedAmount
                    ? "bg-[var(--biz-accent)]"
                    : isOverdue
                    ? "bg-[var(--danger)]"
                    : "bg-[var(--biz-pending-text)]"
                )}
                style={{ "--fill": Math.min(totalReceived / ledger.expectedAmount, 1) } as React.CSSProperties}
              />
            </div>
          </div>

          {/* Tags */}
          {ledger.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1">
              {ledger.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full px-2 py-0.5 text-caption"
                  style={{ background: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Fully paid prompt */}
          {isFullyPaid && (
            <div className="mt-4 flex items-center gap-3 rounded-ui-lg p-3.5" style={{ background: 'var(--biz-accent-soft)' }}>
              <CheckCircle2 size={18} style={{ color: 'var(--biz-accent-text)' }} />
              <div className="flex-1">
                <p className="text-xs font-medium" style={{ color: 'var(--biz-accent-text)' }}>
                  Payment complete! Mark this ledger as completed?
                </p>
              </div>
              <button
                onClick={() => completeLedger(ledger.id)}
                className="min-h-9 rounded-ui-full px-3.5 text-xs font-semibold text-on-accent" style={{ background: 'var(--biz-accent)' }}
              >
                Complete
              </button>
            </div>
          )}
        </div>

        {/* Edit Form */}
        {showEditForm && (
          <div className="card p-5">
            <LedgerForm
              initial={{
                name: ledger.name,
                expectedAmount: ledger.expectedAmount,
                currency: ledger.currency,
                status: ledger.status,
                dueDate: ledger.dueDate,
                tags: ledger.tags,
                notes: ledger.notes,
              }}
              onSubmit={handleEdit}
              onCancel={() => setShowEditForm(false)}
              submitLabel="Save Changes"
            />
          </div>
        )}

        {/* Notes */}
        {ledger.notes && !showEditForm && (
          <div className="card p-5">
            <h3 className="text-section-title mb-2">Notes</h3>
            <p className="whitespace-pre-wrap text-sm" style={{ color: 'var(--text-secondary)' }}>{ledger.notes}</p>
          </div>
        )}

        {/* Payments Section */}
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-section-title">
              Payments <span className="font-numeric font-normal" style={{ color: 'var(--text-muted)' }}>{payments.length}</span>
            </h3>
            {ledger.status === "active" && (
              <button
                onClick={() => setShowPaymentForm(!showPaymentForm)}
                className="-my-2 -mr-2 flex min-h-11 items-center gap-1.5 rounded-ui-full px-3 text-[0.8125rem] font-semibold transition-colors hover:bg-[var(--biz-accent-soft)]"
                style={{ color: 'var(--biz-accent-text)' }}
              >
                <PlusCircle size={16} aria-hidden="true" />
                Log payment
              </button>
            )}
          </div>

          {showPaymentForm && (
            <div className="mb-4">
              <PaymentForm
                ledgerId={ledger.id}
                onSubmit={handleAddPayment}
                onCancel={() => setShowPaymentForm(false)}
              />
            </div>
          )}

          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 py-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-3 w-32 flex-1" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          ) : (
            <PaymentList payments={payments} onDelete={deletePayment} />
          )}
        </div>
      </div>
    </AppShell>
  );
}
