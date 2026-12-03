"use client";

import { useState, useEffect, startTransition, useMemo } from "react";
import dynamic from "next/dynamic";
import { AppShell } from "@/components/layout/AppShell";
import { Plus, Search, Briefcase, ArrowRightLeft } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmptyShopCounter } from "@/components/ui/illustrations/terrain";
import { useLedgers } from "@/hooks/useLedgers";
import { usePayments } from "@/hooks/usePayments";
import { useAllPayments } from "@/hooks/useAllPayments";
import { useBusinessCalculations } from "@/hooks/useBusinessCalculations";
import { useSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/stores/uiStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { LedgerCard } from "@/components/business/LedgerCard";
import { LedgerForm } from "@/components/business/LedgerForm";
import { BusinessKpiCards } from "@/components/business/BusinessKpiCards";
import { TagBreakdown } from "@/components/business/TagBreakdown";
import { RevealOnScroll } from "@/components/motion/RevealOnScroll";

const CollectionChart = dynamic(
  () => import("@/components/business/CollectionChart").then((m) => m.CollectionChart),
  { ssr: false },
);
import { SyncIndicator } from "@/components/sync/SyncIndicator";
import { BusinessExport } from "@/components/business/BusinessExport";
import { SkeletonBusinessKpi, SkeletonLedgerList } from "@/components/ui/Skeleton";
import { BusinessGraphic } from "@/components/ui/illustrations";
import { m, AnimatePresence } from "framer-motion";
import type { LedgerInput, Ledger } from "@/types";

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

// Helper to compute received per ledger — we fetch all payments for all ledgers
function LedgerListWithTotals({
  ledgers,
  filter,
  searchQuery,
}: {
  ledgers: Ledger[];
  filter: string;
  searchQuery: string;
}) {
  const filtered = ledgers.filter((l) => {
    if (filter && filter !== "all" && l.status !== filter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return l.name.toLowerCase().includes(q) || l.tags.some((t) => t.toLowerCase().includes(q));
    }
    return true;
  });

  // Sort by most recent creation, active status first
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      // Active ledgers before completed/cancelled
      const statusOrder = { active: 0, completed: 1, cancelled: 2 } as const;
      const aOrder = statusOrder[a.status] ?? 1;
      const bOrder = statusOrder[b.status] ?? 1;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return b.createdAt - a.createdAt;
    });
  }, [filtered]);

  if (sorted.length === 0) {
    return (
      <div className="card flex flex-col items-center gap-2 px-5 py-12 text-center">
        <Briefcase size={28} strokeWidth={1.6} style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
        <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>No ledgers match</p>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Try a different search or status.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {sorted.map((ledger) => (
        <LedgerCardWithPayments key={ledger.id} ledger={ledger} />
      ))}
    </div>
  );
}

function LedgerCardWithPayments({ ledger }: { ledger: Ledger }) {
  const { totalReceived } = usePayments(ledger.id);
  return <LedgerCard ledger={ledger} totalReceived={totalReceived} />;
}

export default function BusinessPage() {
  usePageTitle("Business");
  const { ledgers, loading, addLedger } = useLedgers();
  const { settings } = useSettings();
  const { payments: allPayments } = useAllPayments();
  const stats = useBusinessCalculations(ledgers, allPayments);
  const [showForm, setShowForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Open ledger form when triggered from FAB / Sidebar via uiStore
  const showLedgerFormStore = useUIStore((s) => s.showLedgerForm);
  const closeLedgerForm = useUIStore((s) => s.closeLedgerForm);

  useEffect(() => {
    if (showLedgerFormStore) {
      startTransition(() => setShowForm(true));
      closeLedgerForm();
    }
  }, [showLedgerFormStore, closeLedgerForm]);

  // Cleanup on unmount — reset ledger form flag
  useEffect(() => {
    return () => { closeLedgerForm(); };
  }, [closeLedgerForm]);

  const handleAddLedger = async (data: LedgerInput) => {
    await addLedger(data);
    setShowForm(false);
  };

  if (!settings.businessMode) {
    return (
      <AppShell>
        <div className="flex flex-col items-center justify-center p-8 text-center">
          <EmptyState
            icon={Briefcase}
            illustration={<BusinessGraphic />}
            title="Business Mode is Off"
            description="Enable Business Mode in Settings to unlock ledger tracking, collection charts, and payment management."
            action={{ label: "Go to Settings", onClick: () => window.location.href = "/settings", color: "emerald" }}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="relative mx-auto min-h-[80vh] max-w-5xl xl:max-w-7xl space-y-4 p-4 sm:p-6 lg:p-8">
        <PageHeader
          actions={
            <>
              <SyncIndicator />
              {ledgers.length > 0 && (
                <BusinessExport ledgers={ledgers} allPayments={allPayments} receivedByLedger={stats.receivedByLedger} />
              )}
              <button
                onClick={() => setShowForm(true)}
                className="btn-primary ml-2 hidden lg:inline-flex"
                style={{ background: 'var(--biz-accent)' }}
              >
                <Plus size={16} aria-hidden="true" />
                New ledger
              </button>
            </>
          }
        >
          <h1 className="font-display text-[1.375rem] font-semibold leading-none" style={{ color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Business</h1>
        </PageHeader>

        {/* Add Form */}
        {showForm && (
          <div className="card p-5">
            <LedgerForm onSubmit={handleAddLedger} onCancel={() => setShowForm(false)} />
          </div>
        )}

        {/* Collection summary */}
        <AnimatePresence mode="wait">
          {loading ? (
            <m.div key="biz-kpi-skeleton" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <SkeletonBusinessKpi />
            </m.div>
          ) : ledgers.length > 0 ? (
          <BusinessKpiCards
            totalExpected={stats.totalExpected}
            totalReceived={stats.totalReceived}
            collectionPercent={stats.collectionPercent}
            activeCount={stats.activeCount}
            overdueCount={stats.overdueCount}
            completedCount={stats.completedCount}
          />
        ) : null}
        </AnimatePresence>

        {/* Analytics */}
        {!loading && ledgers.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <RevealOnScroll>
              <CollectionChart data={stats.monthlyCollections} />
            </RevealOnScroll>
            <RevealOnScroll delay={0.1}>
              <TagBreakdown data={stats.tagBreakdown} />
            </RevealOnScroll>
          </div>
        )}

        {/* Ledgers: title, full-width search, then status chips */}
        {ledgers.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <div className="flex items-baseline justify-between gap-3 px-1">
              <h2 className="text-section-title">Ledgers</h2>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{ledgers.length} total</span>
            </div>
            <div className="relative">
              <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ledgers"
                aria-label="Search ledgers"
                className="h-11 w-full rounded-ui-full pl-10 pr-4 text-sm placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring-biz)]"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
              />
            </div>
            <div role="group" aria-label="Filter by status" className="-mx-4 flex gap-2 overflow-x-auto px-4 scrollbar-hide sm:mx-0 sm:px-0">
              {STATUS_FILTERS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                  className="chip"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Ledger List */}
        <AnimatePresence mode="wait">
          {loading ? (
            <m.div key="ledger-skeleton" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <SkeletonLedgerList />
            </m.div>
          ) : ledgers.length === 0 && !showForm ? (
          <EmptyState
            icon={Briefcase}
            secondaryIcon={ArrowRightLeft}
            illustration={<EmptyShopCounter />}
            title="Open for business"
            description="Track client payments, freelance projects, or business receivables. Create your first ledger to get started."
            action={{ label: "Create First Ledger", onClick: () => setShowForm(true), color: "emerald" }}
          />
        ) : (
          <LedgerListWithTotals
            ledgers={ledgers}
            filter={statusFilter}
            searchQuery={searchQuery}
          />
        )}
        </AnimatePresence>
      </div>
    </AppShell>
  );
}
