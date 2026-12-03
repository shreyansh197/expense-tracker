"use client";

import { useMemo } from "react";
import { scaleBand, scaleLinear } from "@visx/scale";
import { Group } from "@visx/group";
import { Bar } from "@visx/shape";
import { ParentSize } from "@visx/responsive";
import { EmptyState } from "@/components/ui/EmptyState";
import { DataTableView, type DataTableColumn } from "@/components/ui/DataTableView";
import { useCurrency } from "@/hooks/useCurrency";
import { BarChart3 } from "lucide-react";

type CollectionRow = CollectionChartProps["data"][number];

function monthLabel(month: string, style: "short" | "long"): string {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Date(year, monthIndex - 1, 1).toLocaleDateString(undefined, { month: style, year: style === "long" ? "numeric" : undefined });
}

interface CollectionChartProps {
  data: { month: string; received: number; expected: number }[];
}

const MARGIN = { top: 12, right: 8, bottom: 28, left: 8 };

function Chart({ data, width, height }: { data: CollectionChartProps["data"]; width: number; height: number }) {
  const formatted = useMemo(
    () => data.map((d) => ({
      ...d,
      label: monthLabel(d.month, "short"),
    })),
    [data],
  );

  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = height - MARGIN.top - MARGIN.bottom;

  const xScale = useMemo(
    () => scaleBand<string>({ domain: formatted.map((d) => d.label), range: [0, innerW], padding: 0.3 }),
    [formatted, innerW],
  );

  const maxVal = Math.max(...formatted.map((d) => Math.max(d.expected, d.received)), 1);
  const yScale = useMemo(
    () => scaleLinear<number>({ domain: [0, maxVal], range: [innerH, 0] }),
    [maxVal, innerH],
  );

  // Clamp: before the container has a width the band is 0 and SVG rejects negatives.
  const barWidth = Math.max((xScale.bandwidth() - 2) / 2, 0);

  return (
    <svg width={width} height={height} aria-hidden="true">
      <Group left={MARGIN.left} top={MARGIN.top}>
        {formatted.map((d) => {
          const x = xScale(d.label) ?? 0;
          const expectedH = Math.max(innerH - (yScale(d.expected) ?? 0), 0);
          const receivedH = Math.max(innerH - (yScale(d.received) ?? 0), 0);
          return (
            <Group key={d.label}>
              <Bar
                x={x}
                y={innerH - expectedH}
                width={barWidth}
                height={expectedH}
                rx={3}
                fill="var(--surface-tertiary)"
              />
              <Bar
                x={x + barWidth + 2}
                y={innerH - receivedH}
                width={barWidth}
                height={receivedH}
                rx={3}
                fill="var(--biz-accent)"
              />
              <text
                x={x + xScale.bandwidth() / 2}
                y={innerH + 16}
                textAnchor="middle"
                fill="var(--text-muted)"
                fontSize={10}
              >
                {d.label}
              </text>
            </Group>
          );
        })}
      </Group>
    </svg>
  );
}

export function CollectionChart({ data }: CollectionChartProps) {
  const { formatCurrency } = useCurrency();
  if (data.length === 0) return (
    <div className="card p-5">
      <h3 className="text-section-title mb-3">Monthly collections</h3>
      <EmptyState
        icon={BarChart3}
        title="No collection data"
        description="Collection history will appear here once payments are recorded."
      />
    </div>
  );

  return (
    <div className="card p-5">
      <h3 className="text-section-title mb-3">
        Monthly collections
      </h3>
      <div className="mb-2 flex items-center gap-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--surface-tertiary)" }} />
          <span>Expected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--biz-accent)" }} />
          <span>Received</span>
        </div>
      </div>
      <DataTableView
        toolbarClassName="-mt-9"
        title="Monthly collections"
        columns={collectionColumns(formatCurrency)}
        rows={data}
        getRowKey={(d) => d.month}
      >
        <div style={{ height: 180 }}>
          <ParentSize>{({ width, height }) => <Chart data={data} width={width} height={height} />}</ParentSize>
        </div>
      </DataTableView>
    </div>
  );
}

function collectionColumns(formatCurrency: (n: number) => string): DataTableColumn<CollectionRow>[] {
  return [
    { header: "Month", rowHeader: true, cell: (d) => monthLabel(d.month, "long") },
    { header: "Expected", align: "end", cell: (d) => formatCurrency(d.expected) },
    { header: "Received", align: "end", cell: (d) => formatCurrency(d.received) },
  ];
}