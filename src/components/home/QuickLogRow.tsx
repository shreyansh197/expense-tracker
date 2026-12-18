"use client";

import { ticketTier, ticketStub } from "@/components/paper/ticket";
import type { CategoryId, Expense } from "@/types";
import type { HomeLedger } from "./useHomeLedger";

interface QuickLogRowProps {
  ledger: HomeLedger;
  /** The origin key of the element the form is currently morphing from. */
  morphingOrigin: string | null;
  onPick: (category: CategoryId, el: HTMLElement) => void;
  onRepeat: (expense: Expense) => void;
  /** With no categories yet, the one chip offered: opens the Add form, which asks for the first. */
  onEmpty?: (el: HTMLElement) => void;
  formatCurrency: (n: number) => string;
}

/**
 * The row you actually log from.
 *
 * Categories carry their full names — a chip reading "Eat Out / Order" needs
 * no decoding, which a two-letter code or a lone icon always does. They are
 * ordered by how often each one has been used lately, so the ones you reach
 * for sit under your thumb. The leading chip repeats yesterday's last
 * expense in a single tap, which covers the daily coffee without opening
 * anything at all.
 */
export function QuickLogRow({
  ledger,
  morphingOrigin,
  onPick,
  onRepeat,
  onEmpty,
  formatCurrency,
}: QuickLogRowProps) {
  const { ranked, colors, repeat, categoryName } = ledger;

  return (
    <section aria-label="Quick log" style={{ marginTop: 12 }}>
      <div
        className="es-scroll"
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 8,
          overflowX: "auto",
          // Room below for the tallest tag's drop shadow.
          padding: "6px 24px 10px",
        }}
      >
        {repeat && (
          // The one chip in the row that had no lift, which made it look
          // like a label rather than something you could press.
          <span style={{ position: "relative", flex: "none", display: "inline-flex" }}>
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                transform: "translateY(3px)",
                background: "var(--chip-shadow)",
                borderRadius: 14,
                opacity: 0.55,
              }}
            />
          <button
            type="button"
            className="es-btn es-chip"
            onClick={() => onRepeat(repeat)}
            style={{
              position: "relative",
              background: "var(--paper)",
              height: 46,
              padding: "0 16px",
              borderRadius: 14,
              border: "1.5px solid var(--ink)",
              color: "var(--ink)",
              fontSize: 15,
              fontWeight: 700,
              whiteSpace: "nowrap",
              display: "flex",
              alignItems: "center",
              gap: 7,
              animation: "es-chip-in .55s cubic-bezier(.3,1.5,.45,1) .3s backwards",
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            {(repeat.remark || categoryName(repeat.category))} again · {formatCurrency(repeat.amount)}
          </button>
          </span>
        )}

        {ranked.length === 0 && !repeat && onEmpty && (
          <button
            type="button"
            className="es-btn es-press"
            onClick={(e) => onEmpty(e.currentTarget)}
            style={{ flex: "none", height: 46, padding: "0 18px", borderRadius: 12, background: "var(--card)", color: "var(--ink)", fontSize: 15, fontWeight: 650, whiteSpace: "nowrap", ...ticketStub(5.5) }}
          >
            + Add your first category
          </button>
        )}

        {ranked.map((c, i) => {
          const t = ticketTier(i);
          return (
            <span
              key={c.id}
              style={{
                position: "relative",
                flex: "none",
                display: "inline-flex",
                opacity: morphingOrigin === `CAT-${c.id}` ? 0 : 1,
                animation: "es-chip-in .55s cubic-bezier(.3,1.5,.45,1) backwards",
                animationDelay: `${(0.35 + i * 0.04).toFixed(2)}s`,
              }}
            >
              {/* The lift. A mask clips both box-shadow and drop-shadow
                  away, so the shadow is a second copy of the ticket sitting
                  behind this one — which also means it stays put when the
                  ticket rises on hover. */}
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
                  transform: `translateY(${t.lift}px)`,
                  background: "var(--chip-shadow)",
                  borderRadius: t.radius,
                  ...ticketStub(t.bite),
                }}
              />
              <button
                type="button"
                className="es-btn es-chip es-display"
                data-es-origin={`CAT-${c.id}`}
                onClick={(e) => onPick(c.id, e.currentTarget)}
                style={{
                  position: "relative",
                  height: t.h,
                  padding: `0 ${t.pad}px`,
                  borderRadius: t.radius,
                  background: colors[c.id],
                  color: "var(--on-cat)",
                  fontSize: t.font,
                  fontWeight: 700,
                  letterSpacing: "-0.2px",
                  whiteSpace: "nowrap",
                  ...ticketStub(t.bite),
                }}
              >
                {c.label}
              </button>
            </span>
          );
        })}
      </div>
    </section>
  );
}
