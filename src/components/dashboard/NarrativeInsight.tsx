"use client";

import { m } from "framer-motion";
import { Sparkline } from "@/components/ui/charts/Sparkline";
import { terrainReveal } from "@/lib/motion/variants";
import type { LucideIcon } from "lucide-react";

interface NarrativeInsightProps {
  /** Prose description of the insight */
  text: string;
  /** Optional sparkline data to show inline */
  sparkData?: number[];
  /** Insight type — sets the icon tint */
  type?: "tip" | "warning" | "positive" | "neutral";
  /** Optional icon */
  icon?: LucideIcon;
  className?: string;
}

const typeColors: Record<string, { accent: string; soft: string; sparkColor: string }> = {
  tip: { accent: "var(--info)", soft: "var(--info-soft)", sparkColor: "var(--info)" },
  warning: { accent: "var(--warning-text)", soft: "var(--warning-soft)", sparkColor: "var(--warning)" },
  positive: { accent: "var(--success-text)", soft: "var(--success-soft)", sparkColor: "var(--success)" },
  neutral: { accent: "var(--text-secondary)", soft: "var(--surface-secondary)", sparkColor: "var(--primary)" },
};

export function NarrativeInsight({
  text,
  sparkData,
  type = "neutral",
  icon: Icon,
  className,
}: NarrativeInsightProps) {
  const colors = typeColors[type] ?? typeColors.neutral;

  return (
    <m.div
      className={`card-parchment p-4 ${className ?? ""}`}
      variants={terrainReveal}
      initial="initial"
      whileInView="animate"
      viewport={{ once: true, margin: "-40px" }}
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="flex items-start gap-3">
        {/* The icon chip is the only colour on the card — no accent rails. */}
        {Icon && (
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-ui-full"
            style={{ background: colors.soft, color: colors.accent }}
            aria-hidden="true"
          >
            <Icon size={15} strokeWidth={1.9} />
          </span>
        )}

        <div className="min-w-0 flex-1 self-center">
          <p
            className="text-sm leading-snug"
            style={{ color: "var(--text-primary)" }}
          >
            {text}
          </p>

          {/* Inline sparkline */}
          {sparkData && sparkData.length >= 3 && (
            <div className="mt-2">
              <Sparkline
                data={sparkData}
                width={120}
                height={24}
                color={colors.sparkColor}
                strokeWidth={1.5}
              />
            </div>
          )}
        </div>
      </div>
    </m.div>
  );
}
