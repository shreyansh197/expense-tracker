import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** Leading content — the month switcher on every top-level screen. */
  children: ReactNode;
  /** Quiet trailing actions (sync status, share, help). */
  actions?: ReactNode;
  className?: string;
}

/**
 * The one header every top-level screen shares: title on the left edge of the
 * content column, quiet 44px icon actions on the right. No card, no border —
 * the header sits directly on the page so the first card below it leads.
 */
export function PageHeader({ children, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex min-h-11 items-center justify-between gap-2", className)}>
      <div className="min-w-0 flex-1">{children}</div>
      {actions && (
        // 44px targets overlap by 4px so three actions fit beside the title on a
        // 320px phone; -mr-2.5 optically aligns the last glyph with the card edge below.
        <div className="-mr-2.5 flex shrink-0 items-center [&>*+*]:-ml-1">{actions}</div>
      )}
    </header>
  );
}
