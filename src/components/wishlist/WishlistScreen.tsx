"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SubScreen } from "@/components/you/SubScreen";
import { AmountField, Btn, Field, Note, Said, Sheet, SheetActions } from "@/components/you/parts";
import { Fold, type FoldKind } from "@/components/paper/Fold";
import { useWishlist } from "@/hooks/useWishlist";
import { useCurrency } from "@/hooks/useCurrency";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { getAllCategories } from "@/lib/categories";
import { subMoney, sumMoney } from "@/lib/money";
import { wishCategory } from "@/lib/wishlist";
import { WAIT_DAYS, byChoices, perMonthFor, savedOf, restOf, whenWords, wishState, type WishState, type YM } from "@/lib/wishSavings";
import type { WishItem } from "@/types";
import "@/components/paper/folds.css";

/**
 * The wishlist: things you want, and the money you've put toward them.
 *
 * Three states and nothing hidden. A new thing waits a week (most urges
 * pass). After that you put money toward it — when Today asks at the start
 * of a month, or here, any time. Give it a month and it tells you what a
 * month gets you there. When all of it is put by, it's ready.
 */
export function WishlistScreen() {
  const { items, bought, add, remove, restore, moveToTop, putToward, setBy, markBought } = useWishlist();
  const { formatCurrency, symbol } = useCurrency();
  const { settings } = useSettings();
  const now = new Date();
  const { addExpense } = useExpenses(now.getMonth() + 1, now.getFullYear());
  const money = (n: number) => formatCurrency(Math.round(n));
  const categories = getAllCategories(settings.customCategories, settings.hiddenDefaults);

  const tier = useLayoutTier();
  // Beside the list only on a wide screen. On a smaller landscape iPad the
  // You list already takes the left, and a third column left the wishlist
  // a sliver; there it opens as a sheet over the page.
  const beside = tier === "wide";
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [by, setNewBy] = useState<YM | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; undo?: () => void } | null>(null);

  const picked = pickedId ? items.find((i) => i.id === pickedId) ?? null : null;
  const close = () => setPickedId(null);

  // Escape puts the panel away.
  useEffect(() => {
    if (!pickedId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPickedId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickedId]);

  const submit = () => {
    const r = add(name, Number.parseFloat(amount), undefined, by ?? undefined);
    if (typeof r === "string") return setError(r);
    setAdding(false);
    setName("");
    setAmount("");
    setNewBy(null);
    setError(null);
    setSaid({ text: `Added ${r.name}. Give it a week — if you still want it then, start putting money toward it.` });
  };

  // One tap buys once: a second tap while the first is still logging does nothing.
  const buying = useRef(false);
  const [busy, setBusy] = useState(false);
  const buy = async (item: WishItem) => {
    if (buying.current) return;
    buying.current = true;
    setBusy(true);
    try {
      await buyOnce(item);
    } finally {
      buying.current = false;
      setBusy(false);
    }
  };
  const buyOnce = async (item: WishItem) => {
    const category = wishCategory(item, categories.map((c) => c.id));
    const when = { month: now.getMonth() + 1, year: now.getFullYear() };
    try {
      await addExpense({ category, amount: item.amount, remark: item.name, day: now.getDate(), ...when });
      const fromSavings = markBought(item.id, when);
      setSaid({
        text:
          fromSavings >= item.amount
            ? `${item.name} is yours, paid with what you put by. This month's budget goes up by the same, so today's figure doesn't move.`
            : fromSavings > 0
              ? `${item.name} is yours. The ${money(fromSavings)} you put by paid for part of it (this month's budget goes up by that much); this month carries ${money(subMoney(item.amount, fromSavings))}.`
              : `${item.name} is yours, logged to this month.`,
      });
    } catch (err) {
      setSaid({ text: err instanceof Error ? err.message : "Could not log it." });
    }
    close();
  };

  const label = (s: WishState, i: WishItem) =>
    s.kind === "ready" ? "READY" : s.kind === "waiting" ? `WAIT ${s.daysLeft}D` : `${Math.floor((savedOf(i) / i.amount) * 100)}% PUT BY`;

  const panel = picked ? (
    <WishPanel
      key={picked.id}
      item={picked}
      first={items[0]?.id === picked.id}
      money={money}
      symbol={symbol}
      onPut={(n) => {
        putToward(picked.id, n);
        setSaid({ text: n > 0 ? `${money(n)} put toward ${picked.name}.` : `${money(-n)} taken back from ${picked.name}.` });
      }}
      onBy={(b) => setBy(picked.id, b)}
      onBuy={() => void buy(picked)}
      busy={busy}
      onTop={() => {
        moveToTop(picked.id);
        setSaid({ text: `${picked.name} is first now — the monthly question asks about it first.` });
      }}
      onRemove={() => {
        const gone = picked;
        remove(gone.id);
        close();
        setSaid({ text: `Removed ${gone.name}.`, undo: () => (restore(gone), setSaid(null)) });
      }}
    />
  ) : null;

  const count = items.length;
  const total = sumMoney(items.map(savedOf));
  return (
    <SubScreen title="Wishlist">
      {count > 0 && (
        <section aria-label="Put by for your wishlist" style={{ borderRadius: 16, background: "var(--card)", padding: "16px 18px", boxShadow: "0 1px 0 var(--rule-2)" }}>
          <p className="es-mono" style={{ margin: 0, fontSize: 12, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
            PUT BY FOR YOUR WISHLIST
          </p>
          <p className="es-display" style={{ margin: "6px 0 6px", fontSize: 54, letterSpacing: "-1.5px", lineHeight: 1 }}>
            {money(total)}
          </p>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: "var(--ink-2)" }}>
            {total > 0 ? `Toward ${count === 1 ? "1 thing" : `${count} things`}, of ${money(sumMoney(items.map((i) => i.amount)))}.` : "Nothing yet. Tap a thing to put money toward it."}
          </p>
        </section>
      )}

      <div>
        <div className="es-tear-top" />
        <div className="es-ruled" style={{ ["--ruled-row" as string]: "61px", padding: "0 14px" }}>
          {items.map((i) => {
            const s = wishState(i);
            const on = pickedId === i.id;
            const pct = Math.min(100, Math.round((savedOf(i) / Math.max(i.amount, 0.01)) * 100));
            return (
              <button
                key={i.id}
                type="button"
                className="es-btn es-press"
                // Tapping the open one again puts it away.
                onClick={() => setPickedId(on ? null : i.id)}
                aria-expanded={on}
                aria-label={`${i.name}, ${money(i.amount)}, ${s.kind === "ready" ? "ready" : s.kind === "waiting" ? `waiting, ${s.daysLeft} days left` : `${money(savedOf(i))} put by`}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  width: "100%",
                  minHeight: 62,
                  textAlign: "left",
                  ...(on ? { boxShadow: "inset 3px 0 0 var(--ink)", background: "color-mix(in srgb, var(--ink) 6%, transparent)", margin: "0 -14px", padding: "0 14px", width: "calc(100% + 28px)" } : null),
                }}
              >
                <Fold kind={FOLD[s.kind]} size={30} still />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.25, overflowWrap: "break-word", hyphens: "auto" }}>{i.name}</span>
                  <span aria-hidden="true" style={{ display: "block", height: 4, marginTop: 6, borderRadius: 2, overflow: "hidden", background: "color-mix(in srgb, var(--ink) 10%, transparent)" }}>
                    <span style={{ display: "block", height: "100%", width: `${pct}%`, background: s.kind === "ready" ? "var(--ok)" : "var(--ink)" }} />
                  </span>
                </span>
                {/* Price over status, so a narrow column (iPad split) still leaves the name room. */}
                <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flex: "none" }}>
                  <span className="es-mono" style={{ fontSize: 14 }}>{money(i.amount)}</span>
                  <span className="es-mono" style={{ fontSize: 11, color: s.kind === "ready" ? "var(--ok)" : "var(--ink-3)" }}>
                    {label(s, i)}
                  </span>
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
                {b.fromSavings ? ` · ${money(b.fromSavings)} PUT BY` : ""}
              </span>
            </div>
          ))}
        </section>
      )}

      <Note>
        New things wait {WAIT_DAYS} days — if you still want it then, it&apos;s worth saving for. When a month ends under budget, Today asks how much to put toward the top thing; you can also add money here any time. Bought it? Tap it and say so, or log it with its name in the note.
      </Note>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add something">
        <Field label="What is it" value={name} onChange={setName} placeholder="Camera" maxLength={80} autoFocus />
        <AmountField label="About how much" symbol={symbol} value={amount} onChange={setAmount} onEnter={submit} />
        <MonthPick value={by} onChange={setNewBy} />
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
            <aside className="es-inspector es-inspector-wide" aria-label={picked.name}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <h2 className="es-display" style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 26, letterSpacing: "-0.6px", lineHeight: 1.1 }}>
                  {picked.name}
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
        <Sheet open={!!picked} onClose={close} title={picked?.name ?? ""}>
          {panel}
        </Sheet>
      )}
    </SubScreen>
  );
}

const FOLD: Record<WishState["kind"], FoldKind> = { waiting: "plane", saving: "balloon", ready: "crane" };

const ymKey = (m: YM) => `${m.year}-${m.month}`;

/** "When do you want it?" — a month up to a year out, or none. */
function MonthPick({ value, onChange }: { value: YM | null; onChange: (v: YM | null) => void }) {
  const now = new Date();
  const choices = byChoices(now);
  // A date set earlier that is now past still shows, so the field never lies.
  const list = value && !choices.some((c) => ymKey(c) === ymKey(value)) ? [value, ...choices] : choices;
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="es-mono" style={{ fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
        WHEN DO YOU WANT IT? (OPTIONAL)
      </span>
      <select
        className="es-btn"
        value={value ? ymKey(value) : ""}
        onChange={(e) => {
          const hit = list.find((c) => ymKey(c) === e.target.value);
          onChange(hit ?? null);
        }}
        style={{ height: 46, borderRadius: 13, padding: "0 14px", fontSize: 15, background: "var(--card)", color: "var(--ink)", border: "1px solid var(--rule-2)" }}
      >
        <option value="">No particular month</option>
        {list.map((c) => (
          <option key={ymKey(c)} value={ymKey(c)}>
            By {whenWords(c, now)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One wish: how far along, putting money toward it, and when. */
function WishPanel({
  item,
  first,
  money,
  symbol,
  onPut,
  onBy,
  onBuy,
  busy,
  onTop,
  onRemove,
}: {
  item: WishItem;
  first: boolean;
  money: (n: number) => string;
  symbol: string;
  onPut: (amount: number) => void;
  onBy: (by: YM | null) => void;
  onBuy: () => void;
  busy: boolean;
  onTop: () => void;
  onRemove: () => void;
}) {
  const s = wishState(item);
  const saved = savedOf(item);
  const rest = restOf(item);
  const pct = Math.min(100, Math.round((saved / Math.max(item.amount, 0.01)) * 100));
  const plan = perMonthFor(item);
  const [put, setPut] = useState("");
  const n = Number.parseFloat(put);
  const ok = Number.isFinite(n) && n > 0;

  const line =
    s.kind === "ready"
      ? "You've put by all of it. Go and get it."
      : s.kind === "waiting"
        ? `Added ${WAIT_DAYS - s.daysLeft === 0 ? "today" : `${WAIT_DAYS - s.daysLeft} ${WAIT_DAYS - s.daysLeft === 1 ? "day" : "days"} ago`}. If you still want it in ${s.daysLeft} ${s.daysLeft === 1 ? "day" : "days"}, start putting money toward it — or remove it if the urge has passed.`
        : plan && item.by
          ? `${money(rest)} to go. Put ${money(plan.amount)} a month toward it and it's yours by ${whenWords(item.by)}.`
          : `${money(rest)} to go.`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ borderRadius: 6, background: "var(--ticket, var(--card))", padding: "16px 18px", boxShadow: "0 1px 0 var(--rule-2)" }}>
        <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: s.kind === "ready" ? "var(--ok)" : "var(--ink-3)" }}>
          {s.kind === "ready" ? "READY" : s.kind === "waiting" ? `WAITING · ${s.daysLeft} ${s.daysLeft === 1 ? "DAY" : "DAYS"} LEFT` : "SAVING FOR IT"}
        </p>
        <p className="es-display" style={{ margin: "8px 0 2px", fontSize: 30, letterSpacing: "-0.8px", lineHeight: 1 }}>
          {money(saved)}
          <span style={{ fontSize: 15, fontWeight: 600, color: "var(--ink-3)", letterSpacing: 0 }}> of {money(item.amount)} put by</span>
        </p>
        <div
          role="progressbar"
          aria-label="Put by so far"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          style={{ height: 10, borderRadius: 5, margin: "12px 0 10px", overflow: "hidden", background: "color-mix(in srgb, var(--ink) 10%, transparent)" }}
        >
          <span style={{ display: "block", height: "100%", width: `${pct}%`, borderRadius: 5, background: s.kind === "ready" ? "var(--ok)" : "var(--ink)" }} />
        </div>
        <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>{line}</p>
      </div>

      <section aria-label="Put money toward it" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <AmountField
          label="Put money toward it"
          symbol={symbol}
          value={put}
          onChange={setPut}
          onEnter={() => {
            if (!ok || rest <= 0) return;
            onPut(Math.min(n, rest));
            setPut("");
          }}
        />
        <div style={{ display: "flex", gap: 8 }}>
          {rest > 0 && (
            <Btn
              kind="ink"
              style={{ flex: 1 }}
              disabled={!ok}
              onClick={() => {
                onPut(Math.min(n, rest));
                setPut("");
              }}
            >
              {ok ? `Put ${money(Math.min(n, rest))} by` : "Put it by"}
            </Btn>
          )}
          {saved > 0 && (
            <Btn
              disabled={!ok}
              onClick={() => {
                onPut(-Math.min(n, saved));
                setPut("");
              }}
            >
              Take back
            </Btn>
          )}
        </div>
      </section>

      {s.kind !== "ready" && <MonthPick value={item.by ?? null} onChange={onBy} />}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Btn kind={s.kind === "ready" ? "ink" : "quiet"} onClick={onBuy} disabled={busy} style={{ flex: "1 0 100%" }}>
          I bought it
        </Btn>
        {!first && <Btn onClick={onTop}>Move to top</Btn>}
        <Btn onClick={onRemove}>Remove</Btn>
      </div>
    </div>
  );
}
