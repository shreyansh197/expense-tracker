"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { SubScreen } from "@/components/you/SubScreen";
import { AmountField, Btn, Field, Note, Said, Sheet, SheetActions } from "@/components/you/parts";
import { Fold, type FoldKind } from "@/components/paper/Fold";
import { useWishlist } from "@/hooks/useWishlist";
import { useWishSavings } from "@/hooks/useWishSavings";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useCurrency } from "@/hooks/useCurrency";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { getAllCategories } from "@/lib/categories";
import { subMoney } from "@/lib/money";
import { judgeWish, wishCategory } from "@/lib/wishlist";
import { roomToReach, whenWords, type WishProgress, type WishSavings, type YM } from "@/lib/wishSavings";
import "@/components/paper/folds.css";

type State = "ready" | "today" | "saving";

/**
 * The wishlist: things you want, and the money for them.
 *
 * Nothing to pay into and nothing to log. Whatever a month leaves under its
 * budget, once it closes, is saved for the list — the top thing first, then
 * the next. Each row shows how much of it is there and the month it should
 * be ready. Two ways to get there sooner: spend less, or "make room" (keep
 * a little out of the daily figure each month). Buy it, and the part the
 * savings paid doesn't count against the month you bought it in.
 */
export function WishlistScreen() {
  const { items, bought, add, remove, restore, moveToTop, setRoom, markBought } = useWishlist();
  const savings = useWishSavings();
  const { ctx } = useMonthContext();
  const { formatCurrency, symbol } = useCurrency();
  const { settings } = useSettings();
  const now = new Date();
  const { addExpense } = useExpenses(now.getMonth() + 1, now.getFullYear());
  const money = (n: number) => formatCurrency(Math.round(n));
  const categories = getAllCategories(settings.customCategories, settings.hiddenDefaults);

  const tier = useLayoutTier();
  const beside = tier === "desk" || tier === "wide";
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; undo?: () => void } | null>(null);

  const progress = savings?.progress ?? items.map((item) => ({ item, saved: 0, rest: item.amount, ready: false, readyIn: null }));
  const stateOf = useMemo(() => {
    return (p: WishProgress): State => {
      if (p.ready) return "ready";
      // The rest of it fits this month without leaving the days after short.
      if (ctx && judgeWish({ ...p.item, amount: p.rest }, ctx).fold === "go") return "today";
      return "saving";
    };
  }, [ctx]);
  const picked = pickedId ? progress.find((p) => p.item.id === pickedId) ?? null : null;
  const close = () => setPickedId(null);

  // Escape puts the panel away.
  useEffect(() => {
    if (!pickedId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPickedId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickedId]);

  const submit = () => {
    const r = add(name, Number.parseFloat(amount));
    if (typeof r === "string") return setError(r);
    setAdding(false);
    setName("");
    setAmount("");
    setError(null);
    setSaid({ text: `Added ${r.name}.` });
    setPickedId(r.id);
  };

  const buy = async (p: WishProgress) => {
    const category = wishCategory(p.item, categories.map((c) => c.id));
    const fromSavings = Math.min(p.saved, p.item.amount);
    try {
      await addExpense({
        category,
        amount: p.item.amount,
        remark: p.item.name,
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
      });
      markBought(p.item.id, fromSavings, { month: now.getMonth() + 1, year: now.getFullYear() });
      setSaid({
        text:
          fromSavings >= p.item.amount
            ? `${p.item.name} is yours. Your savings paid for it, so this month's figure doesn't move.`
            : fromSavings > 0
              ? `${p.item.name} is yours. ${money(fromSavings)} came from savings; this month carries ${money(subMoney(p.item.amount, fromSavings))}.`
              : `${p.item.name} is yours, logged to this month.`,
      });
    } catch (err) {
      setSaid({ text: err instanceof Error ? err.message : "Could not log it." });
    }
    close();
  };

  const label = (p: WishProgress) => {
    const s = stateOf(p);
    if (s === "ready") return "READY";
    if (s === "today") return "TODAY";
    if (!p.readyIn) return "—";
    return tier === "phone"
      ? new Date(p.readyIn.year, p.readyIn.month - 1, 1).toLocaleString("en", { month: "short" }).toUpperCase()
      : whenWords(p.readyIn, now).toUpperCase();
  };

  const panel = picked ? (
    <WishPanel
      key={picked.item.id}
      p={picked}
      state={stateOf(picked)}
      first={progress[0]?.item.id === picked.item.id}
      index={progress.findIndex((x) => x.item.id === picked.item.id)}
      savings={savings}
      remainingDays={ctx?.forecast.remainingDays ?? 0}
      money={money}
      onBuy={() => void buy(picked)}
      onTop={() => {
        moveToTop(picked.item.id);
        setSaid({ text: `${picked.item.name} fills first now.` });
      }}
      onRoom={(perMonth) => setRoom(picked.item.id, perMonth)}
      onRemove={() => {
        const gone = picked.item;
        remove(gone.id);
        close();
        setSaid({ text: `Removed ${gone.name}.`, undo: () => (restore(gone), setSaid(null)) });
      }}
    />
  ) : null;

  const count = items.length;
  return (
    <SubScreen title="Wishlist">
      <SavingsCard savings={savings} count={count} money={money} now={now} />

      {!ctx && count > 0 && <Said tone="err">Set a monthly budget and the list can start filling.</Said>}

      <div>
        <div className="es-tear-top" />
        <div className="es-ruled" style={{ ["--ruled-row" as string]: "61px", padding: "0 14px" }}>
          {progress.map((p) => {
            const s = stateOf(p);
            const on = pickedId === p.item.id;
            const pct = Math.min(100, Math.round((p.saved / Math.max(p.item.amount, 0.01)) * 100));
            return (
              <button
                key={p.item.id}
                type="button"
                className="es-btn es-press"
                // Tapping the open one again puts it away.
                onClick={() => setPickedId(on ? null : p.item.id)}
                aria-expanded={on}
                aria-label={`${p.item.name}, ${money(p.item.amount)}, ${money(p.saved)} saved, ${s === "ready" ? "ready" : s === "today" ? "fits today" : p.readyIn ? `ready in ${whenWords(p.readyIn, now)}` : "no date yet"}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  width: "100%",
                  height: 62,
                  textAlign: "left",
                  ...(on ? { boxShadow: "inset 3px 0 0 var(--ink)", background: "color-mix(in srgb, var(--ink) 6%, transparent)", margin: "0 -14px", padding: "0 14px", width: "calc(100% + 28px)" } : null),
                }}
              >
                <Fold kind={FOLD[s]} size={30} still />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.25, overflowWrap: "anywhere" }}>{p.item.name}</span>
                  <span aria-hidden="true" style={{ display: "block", height: 4, marginTop: 6, borderRadius: 2, overflow: "hidden", background: "color-mix(in srgb, var(--ink) 10%, transparent)" }}>
                    <span style={{ display: "block", height: "100%", width: `${pct}%`, background: s === "ready" ? "var(--ok)" : "var(--ink)" }} />
                  </span>
                </span>
                <span className="es-mono" style={{ fontSize: 14 }}>{money(p.item.amount)}</span>
                <span className="es-mono" style={{ fontSize: 11, minWidth: 48, textAlign: "right", color: s === "saving" ? "var(--ink-2)" : "var(--ok)" }}>
                  {label(p)}
                </span>
              </button>
            );
          })}
          <button type="button" className="es-btn es-press" onClick={() => setAdding(true)} style={{ height: 58, width: "100%", textAlign: "left", fontSize: 15, fontWeight: 650 }}>
            + Add something
          </button>
        </div>
        <div className="es-tear-bottom" />
      </div>

      {said && (
        <Said tone="ok">
          {said.text}
          {said.undo && (
            <button type="button" className="es-btn" onClick={said.undo} style={{ marginLeft: 8, fontWeight: 650, textDecoration: "underline" }}>
              Undo
            </button>
          )}
        </Said>
      )}

      {bought.length > 0 && (
        <section aria-label="Got it" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <p className="es-mono" style={{ margin: "6px 0 0", fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
            GOT IT
          </p>
          {bought.slice(0, 6).map((b) => (
            <div key={b.id} style={{ display: "flex", alignItems: "baseline", gap: 10, fontSize: 14, color: "var(--ink-2)" }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.name}</span>
              <span className="es-mono" style={{ fontSize: 11 }}>
                {new Date(b.boughtAt ?? 0).toLocaleString("en", { month: "short", year: "numeric" }).toUpperCase()}
                {b.fromSavings ? ` · ${money(b.fromSavings)} SAVED` : ""}
              </span>
            </div>
          ))}
        </section>
      )}

      <Note>
        {count === 0
          ? "Add what you want. Whatever a month leaves under its budget fills this list, top first — no separate account, nothing extra to log."
          : "Whatever a month leaves under its budget fills this list, top first. Tap a thing to move it up or make room for it. When you buy it, log it as usual — the app asks if it was this."}
      </Note>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add something">
        <Field label="What is it" value={name} onChange={setName} placeholder="Camera" maxLength={80} autoFocus />
        <AmountField label="About how much" symbol={symbol} value={amount} onChange={setAmount} onEnter={submit} />
        {error && <Said tone="err">{error}</Said>}
        <SheetActions>
          <Btn kind="ink" onClick={submit} style={{ flex: 1 }} disabled={!name.trim() || !(Number.parseFloat(amount) > 0)}>
            Add it
          </Btn>
          <Btn onClick={() => setAdding(false)}>Cancel</Btn>
        </SheetActions>
      </Sheet>

      {beside ? (
        picked &&
        // Out to <body>: the page slides in with a transform, and a transform
        // makes "fixed" mean "fixed to the page" instead of to the window.
        createPortal(
          <div className="es-tokens">
            <aside className="es-inspector es-inspector-wide" aria-label={picked.item.name}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <h2 className="es-display" style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 26, letterSpacing: "-0.6px", lineHeight: 1.1 }}>
                  {picked.item.name}
                </h2>
                <button
                  type="button"
                  className="es-btn es-press"
                  onClick={close}
                  aria-label="Close"
                  style={{ width: 34, height: 34, borderRadius: 17, background: "color-mix(in srgb, var(--ink) 7%, transparent)", display: "grid", placeItems: "center", flex: "none" }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              {panel}
            </aside>
          </div>,
          document.body,
        )
      ) : (
        <Sheet open={!!picked} onClose={close} title={picked?.item.name ?? ""}>
          {panel}
        </Sheet>
      )}
    </SubScreen>
  );
}

const FOLD: Record<State, FoldKind> = { ready: "crane", today: "crane", saving: "balloon" };

function monthsNames(list: YM[], now: Date): string {
  // Past months: the name alone within the last year ("October"), with the year before that.
  const ago = (m: YM) => now.getFullYear() * 12 + now.getMonth() - (m.year * 12 + m.month - 1);
  const names = list.map((m) => (ago(m) < 12 ? new Date(m.year, m.month - 1, 1).toLocaleString("en", { month: "long" }) : whenWords(m, now)));
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The money at the top: what's saved, where it came from, what this month adds. */
function SavingsCard({ savings, count, money, now }: { savings: WishSavings | null; count: number; money: (n: number) => string; now: Date }) {
  if (count === 0 && !savings?.available) return null;
  const monthName = now.toLocaleString("en", { month: "long" });
  const gave = (savings?.months ?? []).filter((m) => m.leftover > 0);
  return (
    <section aria-label="Saved for your wishlist" style={{ borderRadius: 16, background: "var(--card)", padding: "16px 18px", boxShadow: "0 1px 0 var(--rule-2)" }}>
      <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
        SAVED FOR YOUR WISHLIST
      </p>
      {savings?.off === "rollover" ? (
        <p style={{ margin: "8px 0 0", fontSize: 14.5, lineHeight: 1.45 }}>
          Roll-over is on, so what a month leaves goes into the next month instead. Turn it off in Budget and leftovers fill this list.
        </p>
      ) : (
        <>
          <p className="es-display" style={{ margin: "6px 0 4px", fontSize: 34, letterSpacing: "-1px", lineHeight: 1 }}>
            {money(savings?.available ?? 0)}
          </p>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: "var(--ink-2)" }}>
            {gave.length
              ? `What ${monthsNames(gave.slice(-3), now)} left over${gave.length > 3 ? ", and earlier months" : ""}.`
              : "Nothing yet. When a month ends under its budget, what's left lands here."}{" "}
            {savings && savings.thisMonth > 0 ? `${monthName} is on track to add ${money(savings.thisMonth)}.` : `${monthName} looks set to use all of its budget.`}
          </p>
        </>
      )}
    </section>
  );
}

/** One wish: how far along, when, and what to do about it. */
function WishPanel({
  p,
  state,
  first,
  index,
  savings,
  remainingDays,
  money,
  onBuy,
  onTop,
  onRoom,
  onRemove,
}: {
  p: WishProgress;
  state: State;
  first: boolean;
  index: number;
  savings: WishSavings | null;
  remainingDays: number;
  money: (n: number) => string;
  onBuy: () => void;
  onTop: () => void;
  onRoom: (perMonth: number) => void;
  onRemove: () => void;
}) {
  const now = new Date();
  const pct = Math.min(100, Math.round((p.saved / Math.max(p.item.amount, 0.01)) * 100));
  // Months it could be ready by sooner, with what that takes.
  const choices = useMemo(() => {
    if (!savings || savings.off || p.ready || p.item.room) return [];
    const out: { by: YM; perMonth: number }[] = [];
    for (let k = 1; k <= 8 && out.length < 4; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
      const by = { month: d.getMonth() + 1, year: d.getFullYear() };
      if (p.readyIn && by.year * 12 + by.month >= p.readyIn.year * 12 + p.readyIn.month) break;
      const perMonth = roomToReach(savings, index, by, now);
      if (perMonth > 0) out.push({ by, perMonth });
    }
    return out.slice(-3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savings, index, p]);
  const [chosen, setChosen] = useState(0);
  const c = choices[Math.min(chosen, choices.length - 1)];

  const line =
    state === "ready"
      ? "All of it is saved — what your months left over paid for it. Go and get it."
      : state === "today"
        ? `${p.saved > 0 ? `With ${money(p.saved)} saved, the` : "The"} rest fits this month and still keeps you on pace.`
        : p.readyIn
          ? `At what your months usually leave over, it's ready in ${whenWords(p.readyIn, now)}.`
          : "Your months haven't been leaving anything over yet. Make room for it, or spend a little under the daily figure.";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ borderRadius: 6, background: "var(--ticket, var(--card))", padding: "16px 18px", boxShadow: "0 1px 0 var(--rule-2)" }}>
        <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: state === "saving" ? "var(--ink-3)" : "var(--ok)" }}>
          {state === "ready" ? "READY" : state === "today" ? "FITS TODAY" : first ? "FILLING FIRST" : `NUMBER ${index + 1} IN LINE`}
        </p>
        <p className="es-display" style={{ margin: "8px 0 2px", fontSize: 30, letterSpacing: "-0.8px", lineHeight: 1 }}>
          {money(p.saved)}
          <span style={{ fontSize: 15, fontWeight: 600, color: "var(--ink-3)", letterSpacing: 0 }}> of {money(p.item.amount)} saved</span>
        </p>
        <div
          role="progressbar"
          aria-label="Saved so far"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          style={{ height: 10, borderRadius: 5, margin: "12px 0 10px", overflow: "hidden", background: "color-mix(in srgb, var(--ink) 10%, transparent)" }}
        >
          <span style={{ display: "block", height: "100%", width: `${pct}%`, borderRadius: 5, background: state === "ready" ? "var(--ok)" : "var(--ink)" }} />
        </div>
        <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>{line}</p>
      </div>

      {p.item.room ? (
        <section aria-label="Making room" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
            MAKING ROOM FOR IT
          </p>
          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>
            {money(p.item.room.perMonth)} a month is kept out of today&apos;s figure, so each month ends that much further under.
          </p>
          <Btn small onClick={() => onRoom(0)}>
            Stop making room
          </Btn>
        </section>
      ) : (
        choices.length > 0 &&
        c && (
          <section aria-label="Make room for it" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
              WANT IT SOONER?
            </p>
            <div role="radiogroup" aria-label="Ready by" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {choices.map((x, i) => (
                <button
                  key={`${x.by.year}-${x.by.month}`}
                  type="button"
                  role="radio"
                  aria-checked={i === chosen}
                  className="es-btn es-press"
                  onClick={() => setChosen(i)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 12,
                    fontSize: 13.5,
                    fontWeight: 600,
                    background: i === chosen ? "var(--ink)" : "color-mix(in srgb, var(--ink) 7%, transparent)",
                    color: i === chosen ? "var(--paper)" : "var(--ink)",
                  }}
                >
                  By {whenWords(x.by, now)}
                </button>
              ))}
            </div>
            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>
              Make room for <strong style={{ fontWeight: 650 }}>{money(c.perMonth)}</strong> a month.{" "}
              <span style={{ color: "var(--ink-3)" }}>
                Today&apos;s figure drops by about {money(c.perMonth / Math.max(1, remainingDays + 1))} a day — nothing moves anywhere, you just spend that much less.
              </span>
            </p>
            <Btn onClick={() => onRoom(c.perMonth)}>Make room for it</Btn>
          </section>
        )
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Btn kind={state === "saving" ? "quiet" : "ink"} onClick={onBuy} style={{ flex: "1 0 100%" }}>
          {state === "saving" ? "Bought it anyway" : "I bought it"}
        </Btn>
        {!first && <Btn onClick={onTop}>Move to top</Btn>}
        <Btn onClick={onRemove}>Remove</Btn>
      </div>
    </div>
  );
}

