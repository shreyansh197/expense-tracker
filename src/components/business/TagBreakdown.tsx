"use client";

import { useCurrency } from "@/hooks/useCurrency";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tag } from "lucide-react";

interface TagBreakdownProps {
  data: { tag: string; expected: number; received: number; count: number }[];
}

export function TagBreakdown({ data }: TagBreakdownProps) {
  const { formatCurrency } = useCurrency();
  if (data.length === 0) return (
    <div className="card p-5">
      <h3 className="text-section-title">By tag</h3>
      <EmptyState
        compact
        icon={Tag}
        title="No tags yet"
        description="Tag your business ledgers to see breakdowns here."
      />
    </div>
  );

  return (
    <div className="card p-5">
      <h3 className="text-section-title mb-4">
        By tag
      </h3>
      <div className="space-y-4">
        {data.map((item) => {
          const percent = item.expected > 0 ? (item.received / item.expected) * 100 : 0;
          return (
            <div key={item.tag}>
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-sm" style={{ color: "var(--text-primary)" }}>
                    {item.tag}
                  </span>
                  <span className="shrink-0 text-xs" style={{ color: "var(--text-muted)" }}>{item.count} ledger{item.count !== 1 ? "s" : ""}</span>
                </div>
                <span className="shrink-0 text-xs text-amount font-numeric" style={{ color: "var(--text-secondary)" }}>
                  {formatCurrency(item.received)} / {formatCurrency(item.expected)}
                </span>
              </div>
              <div className="meter-track mt-2 h-1.5 w-full" style={{ background: "var(--surface-secondary)" }}>
                <div
                  className="meter-fill rounded-full"
                  style={{ "--fill": Math.min(percent, 100) / 100, background: "var(--biz-accent)" } as React.CSSProperties}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
