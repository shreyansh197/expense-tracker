"use client";

import { Share2 } from "lucide-react";
import { MonthSwitcher } from "@/components/layout/MonthSwitcher";
import { PageHeader } from "@/components/layout/PageHeader";
import { SyncIndicator } from "@/components/sync/SyncIndicator";
import { QuickHelpButton } from "@/components/ui/QuickHelpButton";
import { AnalyticsPeriodSelector } from "@/components/analytics/AnalyticsPeriodSelector";
import type { AnalyticsPeriod } from "@/lib/analyticsCharts";

export interface AnalyticsHeaderProps {
  period: AnalyticsPeriod;
  onPeriodChange: (period: AnalyticsPeriod) => void;
  /** Omit to hide the share action (e.g. while there is no data). */
  onShare?: () => void;
}

const PAGE_TIPS = [
  "The top card answers “how is this month going?” — total, budget context and projection",
  "Use 3, 6 or 12 months to change how far back the Month Ridge compares",
  "Every chart has a Table button with the exact numbers",
  "Open Deep Dive for rolling averages, category velocity, merchants, seasons, year over year and the what-if Time Machine",
  "Share exports a branded image summary you can save or send",
];

/**
 * Analytics header. The first row is the shared `PageHeader` (month on the
 * left, quiet icon actions on the right — the same on every top-level screen).
 * The 3M / 6M / 12M period selector always owns a full row of its own beneath
 * it, so it can never squeeze or clip the month controls. DOM order matches
 * visual order at every breakpoint.
 */
export function AnalyticsHeader({ period, onPeriodChange, onShare }: AnalyticsHeaderProps) {
  return (
    <div className="space-y-3">
      <PageHeader
        actions={
          <>
            <SyncIndicator />
            {onShare && (
              <button
                type="button"
                onClick={onShare}
                className="flex h-11 min-w-[44px] items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)] active:bg-[var(--surface-hover)]"
                style={{ color: "var(--text-secondary)" }}
                aria-label="Share analytics summary"
              >
                <Share2 size={19} strokeWidth={1.7} aria-hidden="true" />
              </button>
            )}
            <QuickHelpButton pageTips={PAGE_TIPS} pageLabel="Analytics" />
          </>
        }
      >
        <MonthSwitcher />
      </PageHeader>
      <AnalyticsPeriodSelector value={period} onChange={onPeriodChange} className="w-full md:max-w-xs" />
    </div>
  );
}
