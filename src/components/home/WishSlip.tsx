"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Stamp } from "@/components/paper/Stamp";
import { Btn, Said } from "@/components/you/parts";
import { useWishlist } from "@/hooks/useWishlist";
import { useWishSavings } from "@/hooks/useWishSavings";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { getAllCategories } from "@/lib/categories";
import { judgeWish, wishCategory, wishMonthKey } from "@/lib/wishlist";
import type { WishProgress } from "@/lib/wishSavings";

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
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...list.filter((k) => k !== key), key].slice(-50)));
  } catch {
    /* private mode: it shows again next time */
  }
  window.dispatchEvent(new Event(SHOWN_EVENT));
}

/**
 * The wishlist's moment on Today. When everything a wish costs has been
 * saved — "The money for Camera is there" — or when this month can cover
 * the rest of it today, a slip says so, and buying it is one tap: it's
 * logged, and the part savings paid doesn't count against this month.
 * Once a month per thing, one thing a day, and only when no other slip
 * is up.
 */
export function WishSlip({ formatCurrency }: { formatCurrency: (n: number) => string }) {
  const { items } = useWishlist();
  if (items.length === 0) return null;
  return <WishSlipFor formatCurrency={formatCurrency} />;
}

function WishSlipFor({ formatCurrency }: { formatCurrency: (n: number) => string }) {
  const { markBought } = useWishlist();
  const savings = useWishSavings();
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

  const today = `day@${year}-${String(month).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const quiet = raw === "ssr" || shown.has(today) || !savings;
  // Saved in full first; then one this month can finish today.
  const pick: { p: WishProgress; why: "ready" | "fits" } | null = (() => {
    if (quiet || !savings) return null;
    const unseen = (p: WishProgress) => !shown.has(wishMonthKey(p.item.id, month, year));
    const ready = savings.progress.find((p) => p.ready && unseen(p));
    if (ready) return { p: ready, why: "ready" };
    const fits = ctx ? savings.progress.find((p) => unseen(p) && judgeWish({ ...p.item, amount: p.rest }, ctx).fold === "go") : undefined;
    return fits ? { p: fits, why: "fits" } : null;
  })();
  if (!pick && !said) return null;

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
          {pick ? (
            <>
              <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35 }}>
                {pick.why === "ready" ? (
                  <>
                    The money for <strong style={{ fontWeight: 650 }}>{pick.p.item.name}</strong> is there — {money(pick.p.item.amount)}, saved from what your months left over.
                  </>
                ) : (
                  <>
                    Yours today: <strong style={{ fontWeight: 650 }}>{pick.p.item.name}</strong>.{" "}
                    {pick.p.saved > 0 ? `${money(pick.p.saved)} is saved; this month can cover the rest.` : `${money(pick.p.item.amount)} fits this month and keeps you on pace.`}
                  </>
                )}
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn
                  small
                  kind="ink"
                  onClick={async () => {
                    const item = pick.p.item;
                    const ids = getAllCategories(settings.customCategories, settings.hiddenDefaults).map((c) => c.id);
                    const fromSavings = Math.min(pick.p.saved, item.amount);
                    try {
                      await addExpense({ category: wishCategory(item, ids), amount: item.amount, remark: item.name, day: now.getDate(), month, year });
                      markBought(item.id, fromSavings, { month, year });
                      markShown(today);
                      setSaid(
                        fromSavings >= item.amount
                          ? `${item.name} is yours. Savings paid for it, so today's figure doesn't move.`
                          : `${item.name} is yours — logged.`,
                      );
                      setTimeout(() => setSaid(null), 3600);
                    } catch (err) {
                      setSaid(err instanceof Error ? err.message : "Could not log it.");
                    }
                  }}
                >
                  I bought it
                </Btn>
                <Btn small onClick={() => putAway(wishMonthKey(pick.p.item.id, month, year))}>
                  Not yet
                </Btn>
              </div>
            </>
          ) : (
            <Said tone="ok">{said}</Said>
          )}
        </div>
        {pick && (
          <Stamp kind="double" tilt={-8} delay={0.4} size={14} style={{ color: "var(--ok)" }}>
            {pick.why === "ready" ? "Saved" : "Fits"}
          </Stamp>
        )}
      </div>
    </section>
  );
}
