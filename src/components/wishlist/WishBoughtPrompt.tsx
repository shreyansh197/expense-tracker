"use client";

import { useEffect, useState } from "react";
import { Btn } from "@/components/you/parts";
import { useWishlist } from "@/hooks/useWishlist";
import { useCurrency } from "@/hooks/useCurrency";
import { subMoney } from "@/lib/money";
import { matchPurchase } from "@/lib/wishSavings";
import type { WishItem } from "@/types";

/** Dispatched on window by the log form for every new spend. */
export const SPEND_EVENT = "es:spend-logged";
export interface SpendLogged {
  amount: number;
  remark: string;
  category: string;
  month: number;
  year: number;
}

/**
 * "Was this the Camera from your wishlist?"
 *
 * After any new spend, from any screen, the note is checked against the
 * list: one shared word is enough ("sony a7 camera" finds "Camera"). The
 * price is never used to guess. A match is asked about, never assumed.
 * Yes: it moves to "Got it", and what was put by for it is added to that
 * month's budget, so the month carries only the rest.
 */
export function WishBoughtPrompt() {
  const { items, markBought } = useWishlist();
  const { formatCurrency } = useCurrency();
  const [ask, setAsk] = useState<{ item: WishItem; spend: SpendLogged } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const onSpend = (e: Event) => {
      const spend = (e as CustomEvent<SpendLogged>).detail;
      if (!spend || items.length === 0) return;
      const m = matchPurchase(items, spend);
      // After the form has folded away, not over it.
      if (m) setTimeout(() => setAsk({ item: m, spend }), 520);
    };
    window.addEventListener(SPEND_EVENT, onSpend);
    return () => window.removeEventListener(SPEND_EVENT, onSpend);
  }, [items]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 4200);
    return () => clearTimeout(t);
  }, [done]);

  if (!ask && !done) return null;
  return <PromptCard ask={ask} done={done} onDone={setDone} onClose={() => setAsk(null)} markBought={markBought} formatCurrency={formatCurrency} />;
}

function PromptCard({
  ask,
  done,
  onDone,
  onClose,
  markBought,
  formatCurrency,
}: {
  ask: { item: WishItem; spend: SpendLogged } | null;
  done: string | null;
  onDone: (s: string) => void;
  onClose: () => void;
  markBought: (id: string, when: { month: number; year: number }, paid?: number) => number;
  formatCurrency: (n: number) => string;
}) {
  const money = (n: number) => formatCurrency(Math.round(n));

  return (
    <div className="es-tokens">
      <div
        role="dialog"
        aria-label="From your wishlist"
        aria-live="polite"
        className="es-slip"
        style={{
          position: "fixed",
          left: 12,
          right: 12,
          bottom: "calc(96px + env(safe-area-inset-bottom, 0px))",
          maxWidth: 430,
          marginInline: "auto",
          zIndex: 70,
          borderRadius: 18,
          background: "var(--card)",
          boxShadow: "0 12px 34px rgba(0,0,0,.22)",
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
          FROM YOUR WISHLIST
        </p>
        {ask ? (
          <>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.4 }}>
              Was this the <strong style={{ fontWeight: 650 }}>{ask.item.name}</strong>?
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn
                small
                kind="ink"
                style={{ flex: 1 }}
                onClick={() => {
                  // Close first: a second tap then has nothing to hit.
                  onClose();
                  const fromSavings = markBought(ask.item.id, { month: ask.spend.month, year: ask.spend.year }, ask.spend.amount);
                  onDone(
                    fromSavings >= ask.spend.amount
                      ? `${ask.item.name} is yours, paid with what you put by — this month's figure doesn't move.`
                      : fromSavings > 0
                        ? `${ask.item.name} is yours. The ${money(fromSavings)} you put by covers part of it; this month carries ${money(subMoney(ask.spend.amount, fromSavings))}.`
                        : `${ask.item.name} is yours. Off the list.`,
                  );
                }}
              >
                Yes, I got it
              </Btn>
              <Btn small onClick={onClose}>
                No
              </Btn>
            </div>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.4, color: "var(--ok)" }}>{done}</p>
        )}
      </div>
    </div>
  );
}
