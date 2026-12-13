"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { SubScreen } from "@/components/you/SubScreen";
import { AmountField, Btn, Field, Note, Said, Sheet, SheetActions } from "@/components/you/parts";
import { VerdictTicket } from "@/components/afford/VerdictTicket";
import { Fold, type FoldKind } from "@/components/paper/Fold";
import { useWishlist } from "@/hooks/useWishlist";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useCurrency } from "@/hooks/useCurrency";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { getAllCategories } from "@/lib/categories";
import { judgeWish, monthName, sortVerdicts, wishCategory, type Fold as Verdict, type WishVerdict } from "@/lib/wishlist";
import type { WishItem } from "@/types";
import "@/components/paper/folds.css";

const FOLD: Record<Verdict, FoldKind> = { go: "crane", wait: "plane", over: "crumple" };
const INK: Record<Verdict, string> = { go: "var(--ok)", wait: "var(--over)", over: "var(--ink-3)" };
const NUMBER_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * The wishlist: each thing answered against the month you are in.
 *
 * What it is for: put something here instead of buying it today, and it
 * gets the month it fits. The answers are worked out again every time, so
 * "comfortable from February" becomes "today" on its own as the months go
 * by — and that morning Today shows a slip ("Yours today: Headphones") and,
 * with notifications on, a 10 am note says so. One tap there logs it.
 * Nothing expires; each thing is only mentioned once a month.
 */
export function WishlistScreen() {
  const { items, add, remove, restore } = useWishlist();
  const { ctx } = useMonthContext();
  const { formatCurrency, symbol } = useCurrency();
  const { settings } = useSettings();
  const now = new Date();
  const { addExpense } = useExpenses(now.getMonth() + 1, now.getFullYear());
  const money = (n: number) => formatCurrency(Math.round(n));
  const categories = getAllCategories(settings.customCategories, settings.hiddenDefaults);
  const label = (id: string) => categories.find((c) => c.id === id)?.label ?? id;

  const verdicts = useMemo(() => (ctx ? sortVerdicts(items.map((i) => judgeWish(i, ctx))) : []), [items, ctx]);
  const yoursToday = verdicts.filter((v) => v.fold === "go").length;
  // Without a budget there is nothing to answer against; the list still shows.
  const rows: { item: WishItem; v: WishVerdict | null }[] = ctx
    ? verdicts.map((v) => ({ item: v.item, v }))
    : items.map((item) => ({ item, v: null }));

  const tier = useLayoutTier();
  // Landscape iPad: the answer stands beside the list (like All entries'
  // inspector) instead of coming up over it. One is always showing.
  const beside = tier === "desk" || tier === "wide";
  const [pickedId, setPickedId] = useState<string | null>(null);
  const pickedOnPhone = pickedId ? verdicts.find((v) => v.item.id === pickedId) ?? null : null;
  const picked = beside ? (pickedOnPhone ?? verdicts[0] ?? null) : pickedOnPhone;
  const setPicked = (v: WishVerdict | null) => setPickedId(v ? v.item.id : null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; undo?: () => void } | null>(null);

  const submit = () => {
    const r = add(name, Number.parseFloat(amount));
    if (typeof r === "string") return setError(r);
    setAdding(false);
    setName("");
    setAmount("");
    setError(null);
    setSaid({ text: `Added ${r.name}. Here's when it fits.` });
    // Answer it straight away: the point of adding is to know when.
    setPickedId(r.id);
  };

  const bought = async (v: WishVerdict) => {
    const category = wishCategory(v.item, categories.map((c) => c.id));
    try {
      await addExpense({
        category,
        amount: v.item.amount,
        remark: v.item.name,
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
      });
      remove(v.item.id);
      setSaid({ text: `Logged ${money(v.item.amount)} to ${label(category)}. Off the list.` });
    } catch (err) {
      setSaid({ text: err instanceof Error ? err.message : "Could not log it." });
    }
    setPicked(null);
  };

  // A phone has room for "FEB"; an iPad says the month.
  const shortWhen = (v: WishVerdict) =>
    v.fold === "go"
      ? "TODAY"
      : v.answer.affordableFrom
        ? tier === "phone"
          ? new Date(v.answer.affordableFrom.year, v.answer.affordableFrom.month - 1, 1).toLocaleString("en", { month: "short" }).toUpperCase()
          : monthName(v.answer.affordableFrom).toUpperCase()
        : "—";

  // The answer to the picked item: in a sheet on a phone or portrait iPad,
  // beside the list in landscape.
  const ticket =
    picked && ctx ? (
      <VerdictTicket
        title={`${picked.item.name.toUpperCase()} · ${money(picked.item.amount)}`}
        fold={picked.fold}
        answer={picked.answer}
        remainingDays={ctx.forecast.remainingDays}
        money={money}
      >
        <Btn kind={picked.fold === "go" ? "ink" : "quiet"} onClick={() => void bought(picked)} style={{ flex: 1 }}>
          {picked.fold === "go" ? "Mark as bought" : "Buy it anyway"}
        </Btn>
        <Btn
          onClick={() => {
            const gone = picked.item;
            remove(gone.id);
            setPicked(null);
            setSaid({
              text: `Removed ${gone.name}.`,
              undo: () => {
                restore(gone);
                setSaid(null);
              },
            });
          }}
        >
          Remove
        </Btn>
      </VerdictTicket>
    ) : null;

  const count = items.length;
  const kicker =
    count === 0
      ? "NOTHING ON IT YET"
      : `${count} ${count === 1 ? "THING" : "THINGS"} · ${yoursToday === 0 ? "NONE" : (NUMBER_WORDS[yoursToday] ?? String(yoursToday)).toUpperCase()} ${yoursToday === 1 ? "IS" : "ARE"} YOURS TODAY`;

  return (
    <SubScreen title="Wishlist">
      <p className="es-mono" style={{ margin: "-6px 0 0", fontSize: 11, color: "var(--ink-3)" }}>
        {kicker}
      </p>

      {!ctx && count > 0 && <Said tone="err">Set a monthly budget and each of these gets an answer.</Said>}

      <div>
        <div className="es-tear-top" />
        <div className="es-ruled" style={{ ["--ruled-row" as string]: "57px", padding: "0 14px" }}>
          {rows.map(({ item, v }) => (
            <button
              key={item.id}
              type="button"
              className="es-btn es-press"
              onClick={() => v && setPicked(v)}
              aria-current={beside && picked?.item.id === item.id ? "true" : undefined}
              aria-label={`${item.name}, ${money(item.amount)}${v ? `, ${v.fold === "go" ? "yours today" : shortWhen(v) === "—" ? "no date yet" : `comfortable from ${shortWhen(v)}`}` : ""}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 11,
                width: "100%",
                height: 58,
                textAlign: "left",
                ...(beside && picked?.item.id === item.id
                  ? { boxShadow: "inset 3px 0 0 var(--ink)", background: "color-mix(in srgb, var(--ink) 6%, transparent)", margin: "0 -14px", padding: "0 14px", width: "calc(100% + 28px)" }
                  : null),
              }}
            >
              {v ? <Fold kind={FOLD[v.fold]} size={30} still /> : <span style={{ width: 30 }} />}
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
              <span className="es-mono" style={{ fontSize: 14 }}>{money(item.amount)}</span>
              {v && (
                <span className="es-mono" style={{ fontSize: 11, minWidth: 44, textAlign: "right", color: INK[v.fold] }}>
                  {shortWhen(v)}
                </span>
              )}
            </button>
          ))}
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

      <Note>
        {count === 0
          ? "Saving up for something? Put it here instead of buying it today. Each thing gets the month it fits — and when one fits, Today tells you."
          : "Dates move on their own as your months do. The morning one fits, Today shows it — and a 10 am note says so, if notifications are on. One tap logs it."}
      </Note>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add something">
        <Field label="What is it" value={name} onChange={setName} placeholder="Headphones" maxLength={80} autoFocus />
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
        ticket &&
        picked &&
        // Out to <body>: the page slides in with a transform, and a transform
        // makes "fixed" mean "fixed to the page" instead of to the window.
        createPortal(
          <div className="es-tokens">
            <aside className="es-inspector es-inspector-wide" aria-label={`${picked.item.name}: the answer`}>
              <h2 className="es-display" style={{ margin: 0, fontSize: 26, letterSpacing: "-0.6px", lineHeight: 1.1 }}>
                {picked.item.name}
              </h2>
              {ticket}
            </aside>
          </div>,
          document.body,
        )
      ) : (
        <Sheet open={!!picked} onClose={() => setPicked(null)} title={picked?.item.name ?? ""}>
          {ticket}
        </Sheet>
      )}
    </SubScreen>
  );
}
