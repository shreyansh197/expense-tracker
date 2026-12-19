"use client";

import { useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Stamp } from "@/components/paper/Stamp";
import { Btn, Said } from "@/components/you/parts";
import { useWishlist } from "@/hooks/useWishlist";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { getAllCategories } from "@/lib/categories";
import { subMoney, sumMoney, typedAmount } from "@/lib/money";
import { monthKeyOf } from "@/lib/notificationDigest";
import { resolveMonthBudgetFor } from "@/lib/onboarding";
import { wishCategory, wishMonthKey } from "@/lib/wishlist";
import { askChips, monthBefore, monthlyAsk, restOf, wishState } from "@/lib/wishSavings";

/** What has been answered on Today: "asked@2026-11" for a month's question, wishMonthKey for a ready thing. */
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
 * The wishlist's one moment on Today.
 *
 * At the start of a month, if the month before closed under its budget:
 * "November ended ₹16,374 under budget. Put some toward the Camera?" The
 * amount is theirs to type (or tap ₹500 / ₹1,000 / …); nothing is
 * suggested as "all of it", and they can pick another thing on the list.
 *
 * Otherwise, when everything a thing costs is put by: "You've put by all
 * ₹45,000 for the Camera" — once a month, with "I bought it".
 */
export function WishSlip({ formatCurrency }: { formatCurrency: (n: number) => string }) {
  const { items } = useWishlist();
  if (items.length === 0) return null;
  return <WishSlipFor formatCurrency={formatCurrency} />;
}

function WishSlipFor({ formatCurrency }: { formatCurrency: (n: number) => string }) {
  const { items, putToward, markBought } = useWishlist();
  const { settings } = useSettings();
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const last = monthBefore({ month, year });
  const { addExpense } = useExpenses(month, year);
  const { expenses: lastRows, loading } = useExpenses(last.month, last.year);
  const raw = useSyncExternalStore(subscribeShown, readShown, () => "ssr");
  const [leaving, setLeaving] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [forId, setForId] = useState<string | null>(null);
  const fieldId = useId();
  // One tap buys once: ignore a second tap while the first is still logging.
  const buying = useRef(false);
  const [busy, setBusy] = useState(false);
  const { symbol } = useCurrency();

  const shown = useMemo(() => {
    try {
      return new Set<string>(raw === "ssr" ? [] : (JSON.parse(raw) as string[]));
    } catch {
      return new Set<string>();
    }
  }, [raw]);

  const askKey = `asked@${monthKeyOf(last.month, last.year)}`;
  const money = (n: number) => formatCurrency(Math.round(n));

  // With roll-over on, last month's leftover is already in this month's budget: not offered twice.
  const leftover =
    !settings.rolloverEnabled && !loading && lastRows.length > 0
      ? Math.max(0, subMoney(resolveMonthBudgetFor(settings, last.month, last.year, lastRows), sumMoney(lastRows.map((e) => e.amount))))
      : 0;
  const ask = raw !== "ssr" && !shown.has(askKey) ? monthlyAsk(items, leftover) : null;
  const ready = !ask && raw !== "ssr" ? items.find((i) => wishState(i).kind === "ready" && !shown.has(wishMonthKey(i.id, month, year))) : undefined;
  if (!ask && !ready && !said) return null;

  // Which thing, and how much: both the person's.
  const needing = items.filter((i) => !i.boughtAt && restOf(i) > 0);
  const target = (forId && needing.find((i) => i.id === forId)) || ask?.item;
  const cap = target ? Math.min(leftover, restOf(target)) : 0;
  const n = Number.parseFloat(typed);
  const amount = Number.isFinite(n) && n > 0 ? Math.min(n, cap) : 0;

  const putAway = (key: string) => {
    setLeaving(true);
    setTimeout(() => markShown(key), 260);
  };
  const lastName = new Date(last.year, last.month - 1, 1).toLocaleString("en", { month: "long" });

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
          {ask && target ? (
            <>
              <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35 }}>
                {lastName} ended {money(leftover)} under budget. Put some toward{" "}
                {needing.length > 1 ? (
                  <select
                    aria-label="Which thing"
                    value={target.id}
                    onChange={(e) => setForId(e.target.value)}
                    className="es-btn"
                    style={{ font: "inherit", fontWeight: 650, color: "var(--ink)", background: "transparent", borderBottom: "1.5px solid var(--ink)", padding: "0 2px" }}
                  >
                    {needing.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <strong style={{ fontWeight: 650 }}>{target.name}</strong>
                )}
                ? You choose how much.
              </p>
              <label htmlFor={fieldId} style={{ display: "flex", alignItems: "baseline", gap: 4, borderBottom: "2px solid var(--ink)", paddingBottom: 4, marginBottom: 8, maxWidth: 220 }}>
                <span className="es-display" style={{ fontSize: 22 }}>{symbol}</span>
                <input
                  id={fieldId}
                  inputMode="decimal"
                  aria-label="How much to put by"
                  placeholder="0"
                  value={typed}
                  onChange={(e) => setTyped(typedAmount(e.target.value))}
                  className="es-display es-bare"
                  style={{ flex: 1, minWidth: 0, fontSize: 22 }}
                />
              </label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                {askChips(leftover, restOf(target)).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="es-btn es-press"
                    onClick={() => setTyped(String(c))}
                    style={{ padding: "6px 10px", borderRadius: 10, fontSize: 13, fontWeight: 600, background: "color-mix(in srgb, var(--ink) 7%, transparent)" }}
                  >
                    {money(c)}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Btn
                  small
                  kind="ink"
                  disabled={amount <= 0}
                  onClick={() => {
                    putToward(target.id, amount);
                    markShown(askKey);
                    setSaid(`${money(amount)} put toward ${target.name}.`);
                    setTimeout(() => setSaid(null), 3600);
                  }}
                >
                  {amount > 0 ? `Put ${money(amount)} by` : "Put it by"}
                </Btn>
                <Btn small onClick={() => putAway(askKey)}>
                  Not now
                </Btn>
              </div>
            </>
          ) : ready ? (
            <>
              <p style={{ margin: "5px 0 10px", fontSize: 14.5, lineHeight: 1.35 }}>
                You&apos;ve put by all {money(ready.amount)} for <strong style={{ fontWeight: 650 }}>{ready.name}</strong>.
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn
                  small
                  kind="ink"
                  disabled={busy}
                  onClick={async () => {
                    if (buying.current) return;
                    buying.current = true;
                    setBusy(true);
                    const ids = getAllCategories(settings.customCategories, settings.hiddenDefaults).map((c) => c.id);
                    try {
                      await addExpense({ category: wishCategory(ready, ids), amount: ready.amount, remark: ready.name, day: now.getDate(), month, year });
                      markBought(ready.id, { month, year });
                      setSaid(`${ready.name} is yours, paid with what you put by — today's figure doesn't move.`);
                      setTimeout(() => setSaid(null), 3600);
                    } catch (err) {
                      setSaid(err instanceof Error ? err.message : "Could not log it.");
                    } finally {
                      buying.current = false;
                      setBusy(false);
                    }
                  }}
                >
                  I bought it
                </Btn>
                <Btn small onClick={() => putAway(wishMonthKey(ready.id, month, year))}>
                  Not yet
                </Btn>
              </div>
            </>
          ) : (
            <Said tone="ok">{said}</Said>
          )}
        </div>
        {/* The question needs the width for its field; only a ready thing gets a stamp. */}
        {!ask && ready && (
          <Stamp kind="double" tilt={-8} delay={0.4} size={14} style={{ color: "var(--ok)" }}>
            Ready
          </Stamp>
        )}
      </div>
    </section>
  );
}
