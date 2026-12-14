"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Stamp } from "@/components/paper/Stamp";
import { Btn, Said } from "@/components/you/parts";
import { useWishlist } from "@/hooks/useWishlist";
import { useWishPlans } from "@/hooks/useWishPlans";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { getAllCategories } from "@/lib/categories";
import { judgeWish, sortVerdicts, wishCategory, wishMonthKey, wishToShow } from "@/lib/wishlist";
import type { WishItem } from "@/types";

/** Wishes already shown on Today this month, so each is offered once a month. */
const SHOWN_KEY = "expenstream-wish-shown";
const SHOWN_EVENT = "es:wish-shown";

function readShown(): string {
  try {
    return localStorage.getItem(SHOWN_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
function subscribeShown(cb: () => void) {
  window.addEventListener(SHOWN_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SHOWN_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function markShown(key: string) {
  try {
    const list = JSON.parse(readShown()) as string[];
    // The last fifty are plenty: a key is only ever for this month.
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...list.filter((k) => k !== key), key].slice(-50)));
  } catch {
    /* private mode: it shows again next time */
  }
  window.dispatchEvent(new Event(SHOWN_EVENT));
}

/**
 * The wishlist's payoff, on Today. A thing being saved up for that is now
 * all put by: "Paid for — go and get it". Otherwise, the morning a thing
 * fits, a slip says so — with what it still leaves for each day — and logs
 * it in one tap if you buy it. Once a month per thing, and one thing a day; "Not yet"
 * puts it away till next month. Only when no other slip is up, so Today
 * never stacks them.
 */
export function WishSlip({ formatCurrency }: { formatCurrency: (n: number) => string }) {
  const { items } = useWishlist();
  if (items.length === 0) return null;
  return <WishSlipFor items={items} formatCurrency={formatCurrency} />;
}

function WishSlipFor({ items, formatCurrency }: { items: WishItem[]; formatCurrency: (n: number) => string }) {
  const { remove } = useWishlist();
  const plans = useWishPlans();
  const { ctx } = useMonthContext();
  const { settings } = useSettings();
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const { addExpense } = useExpenses(month, year);
  const raw = useSyncExternalStore(subscribeShown, readShown, () => "ssr");
  const [leaving, setLeaving] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const shown = useMemo(() => {
    try {
      return new Set<string>(raw === "ssr" ? [] : (JSON.parse(raw) as string[]));
    } catch {
      return new Set<string>();
    }
  }, [raw]);
  const verdicts = useMemo(() => (ctx ? sortVerdicts(items.map((i) => judgeWish(i, ctx))) : []), [items, ctx]);
  // One wish a day: after "Not yet" or a purchase, the next one waits for tomorrow.
  const today = `day@${year}-${String(month).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const quiet = raw === "ssr" || shown.has(today);
  const paid = quiet ? undefined : items.find((i) => i.plan && plans.states.get(i.id)?.paid && !shown.has(wishMonthKey(`${i.id}:paid`, month, year)));
  const v = quiet || paid ? null : wishToShow(verdicts, shown, month, year);
  if (!v && !paid && !said) return null;

  const money = (n: number) => formatCurrency(Math.round(n));
  const putAway = (key: string) => {
    setLeaving(true);
    setTimeout(() => {
      markShown(key);
      markShown(today);
    }, 260);
  };

  return (
    <section aria-label="From your wishlist" className="es-pad" style={{ marginTop: 14 }}>
      <div
        className={leaving ? "es-slip es-slip-out" : "es-slip"}
        style={{ position: "relative", display: "flex", alignItems: "center", gap: 14, padding: "14px 14px 14px 16px", borderRadius: 16, background: "var(--card)", boxShadow: "0 1px 0 var(--rule-2)" }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
            FROM YOUR WISHLIST
          </p>
          {paid ? (
            <>
              <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35 }}>
                Paid for: <strong style={{ fontWeight: 650 }}>{paid.name}</strong>. All {money(paid.amount)} is put by — go and get it.
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn
                  small
                  kind="ink"
                  onClick={() => {
                    plans.done(paid);
                    markShown(today);
                    setSaid(`${paid.name} is yours. Off the list — the shares already paid for it.`);
                    setTimeout(() => setSaid(null), 3200);
                  }}
                >
                  I&apos;ve bought it
                </Btn>
                <Btn small onClick={() => putAway(wishMonthKey(`${paid.id}:paid`, month, year))}>
                  Later
                </Btn>
              </div>
            </>
          ) : v ? (
            <>
              <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35 }}>
                Yours today: <strong style={{ fontWeight: 650 }}>{v.item.name}</strong>. {money(v.item.amount)} still leaves{" "}
                {ctx && ctx.forecast.remainingDays > 0 ? `${money(Math.max(0, Math.floor(v.answer.freePerDayAfter)))} a day.` : "room this month."}
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn
                  small
                  kind="ink"
                  onClick={async () => {
                    const ids = getAllCategories(settings.customCategories, settings.hiddenDefaults).map((c) => c.id);
                    try {
                      await addExpense({
                        category: wishCategory(v.item, ids),
                        amount: v.item.amount,
                        remark: v.item.name,
                        day: now.getDate(),
                        month,
                        year,
                      });
                      remove(v.item.id);
                      markShown(today);
                      setSaid(`Logged ${money(v.item.amount)}. Off the list — enjoy it.`);
                      setTimeout(() => setSaid(null), 3200);
                    } catch (err) {
                      setSaid(err instanceof Error ? err.message : "Could not log it.");
                    }
                  }}
                >
                  I bought it
                </Btn>
                <Btn small onClick={() => putAway(wishMonthKey(v.item.id, month, year))}>
                  Not yet
                </Btn>
              </div>
            </>
          ) : (
            <Said tone="ok">{said}</Said>
          )}
        </div>
        {(v || paid) && (
          <Stamp kind="double" tilt={-8} delay={0.4} size={14} style={{ color: "var(--ok)" }}>
            {paid ? "Paid" : "Fits"}
          </Stamp>
        )}
      </div>
    </section>
  );
}
