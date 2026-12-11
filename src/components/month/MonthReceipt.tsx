"use client";

import { useCallback, useEffect, useMemo, useState, useDeferredValue } from "react";
import { subMoney, sumMoney } from "@/lib/money";
import { ticketStub, TICKET_SMALL } from "@/components/paper/ticket";
import { SwipeRow } from "@/components/paper/SwipeRow";
import { OtherMonths, entryMatches, takeCarriedSearch } from "./OtherMonths";
import type { CategoryId, Expense } from "@/types";
import type { MonthLedger } from "./useMonthLedger";

const SWIPE_HINT_KEY = "expenstream-swipe-hinted";

interface MonthReceiptProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  onPick: (expense: Expense, el: HTMLElement) => void;
  onRepeat: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
  /** The entry open in the iPad inspector, marked in the list. */
  selectedId?: string | null;
}

type Sort = "recent" | "largest";

/** Entries drawn before the rest is a tap away. */
const PAGE = 25;

/**
 * Every expense of the month, as one continuous receipt.
 *
 * Not a new screen with its own conventions — the same dashed day rules and
 * the same tappable rows as the day receipt on Home, run down the whole
 * month. Filters are the same tickets you log with, so the only thing that
 * changes is what tapping one does: here it narrows the list instead of
 * opening the form.
 */
function Row({
  expense: e,
  first,
  withDate,
  ledger,
  formatCurrency,
  onPick,
  onRepeat,
  onDelete,
  hint,
  onHinted,
  selected = false,
}: {
  selected?: boolean;
  hint?: boolean;
  onHinted?: () => void;
  expense: Expense;
  first: boolean;
  withDate?: string;
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  onPick: (expense: Expense, el: HTMLElement) => void;
  onRepeat: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}) {
  const name = e.remark || ledger.categoryName(e.category);
  return (
    <SwipeRow
      label={name}
      onRepeat={() => onRepeat(e)}
      onDelete={() => onDelete(e)}
      hint={hint}
      onHinted={onHinted}
      // The slip's own side padding, so a torn row comes away across the
      // full width of the receipt instead of out of the middle of it.
      bleed={16}
    >
      <button
        type="button"
        className="es-btn es-row"
        data-es-origin={`ROW-${e.id}`}
        data-picked={selected ? "yes" : undefined}
        aria-current={selected ? "true" : undefined}
        onClick={(ev) => onPick(e, ev.currentTarget)}
        aria-label={`Edit ${name}, ${formatCurrency(e.amount)}`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 11,
          width: "100%",
          height: 46,
          borderTop: first ? "1px dashed var(--rule)" : "1px dashed var(--rule-2)",
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            flex: "none",
            background: ledger.colors[e.category] ?? "var(--ink-3)",
          }}
        />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              display: "block",
              fontSize: 15,
              fontWeight: 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {name}
          </span>
          {(withDate || e.remark || e.isRecurring) && (
            <span className="es-mono" style={{ fontSize: 11, letterSpacing: ".6px", color: "var(--ink-4)" }}>
              {withDate ? `${withDate} · ` : ""}
              {ledger.categoryName(e.category).toUpperCase()}
              {e.isRecurring && " · ↻ AUTO"}
            </span>
          )}
        </span>
        <span className="es-mono" style={{ fontSize: 15, flex: "none" }}>
          −{formatCurrency(e.amount)}
        </span>
      </button>
    </SwipeRow>
  );
}

export function MonthReceipt({ ledger, formatCurrency, onPick, onRepeat, onDelete, selectedId = null }: MonthReceiptProps) {
  // Arriving from "In other months" keeps what was being searched for.
  const [query, setQuery] = useState(takeCarriedSearch);
  // The field updates on every key; the list catches up when the phone is
  // free. On a long month the letters never wait for the filter.
  const deferredQuery = useDeferredValue(query);
  const [picked, setPicked] = useState<Set<CategoryId>>(new Set());
  const [sort, setSort] = useState<Sort>("recent");
  const [shown, setShown] = useState(PAGE);

  // Any change to what is being shown starts the page count again.
  const reset = () => setShown(PAGE);

  const toggle = (id: CategoryId) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return ledger.expenses.filter((e) => {
      if (e.deletedAt) return false;
      if (picked.size > 0 && !picked.has(e.category)) return false;
      if (!q) return true;
      return entryMatches(e, q, ledger.categoryName);
    });
  }, [ledger, deferredQuery, picked]);

  const ordered = useMemo(() => {
    const list = [...filtered];
    return sort === "largest"
      ? list.sort((a, b) => subMoney(b.amount, a.amount))
      : list.sort((a, b) => b.day - a.day || (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [filtered, sort]);

  const page = useMemo(() => ordered.slice(0, shown), [ordered, shown]);

  // Rows can be swiped for Repeat and Delete, which nothing on them says.
  // The first row peeks its tray once, the first time anyone opens a month
  // with something in it, and never again.
  const [hintOn, setHintOn] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(SWIPE_HINT_KEY)) setHintOn(true);
    } catch {
      /* no storage, no hint */
    }
  }, []);
  const hinted = useCallback(() => {
    setHintOn(false);
    try {
      localStorage.setItem(SWIPE_HINT_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);
  const hintId = hintOn ? page[0]?.id : undefined;

  const days = useMemo(() => {
    const byDay = new Map<number, Expense[]>();
    for (const e of page) {
      const list = byDay.get(e.day) ?? [];
      list.push(e);
      byDay.set(e.day, list);
    }
    return [...byDay.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([day, list]) => ({
        day,
        items: list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
        total: sumMoney(list.map((e) => e.amount)),
      }));
  }, [page]);

  const total = useMemo(() => sumMoney(filtered.map((e) => e.amount)), [filtered]);

  // Shared across every slip: a per-day scale would make each rule mean
  // something different and the share tick wander down the page.
  const scaleMax = useMemo(
    () => Math.max(...days.map((d) => d.total), ledger.dailyShare, 1),
    [days, ledger.dailyShare],
  );
  const monthShort = useMemo(
    () => new Date(ledger.year, ledger.month - 1, 1).toLocaleString("en", { month: "short" }).toUpperCase(),
    [ledger.year, ledger.month],
  );

  // Categories actually used this month — filtering by one with nothing in
  // it would just empty the list.
  const used = useMemo(() => {
    const ids = new Set(ledger.expenses.map((e) => e.category));
    return ledger.meta.filter((c) => ids.has(c.id));
  }, [ledger.expenses, ledger.meta]);

  return (
    <div style={{ paddingBottom: 16 }}>
      <div className="es-pad" style={{ marginTop: 18, position: "relative" }}>
        {query !== "" && (
          <button
            type="button"
            className="es-btn"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              reset();
            }}
            style={{ position: "absolute", right: "calc(var(--side, 18px) + 10px)", top: 10, width: 30, height: 30, borderRadius: 15, background: "var(--rule-2)", color: "var(--ink-2)", display: "grid", placeItems: "center", zIndex: 1 }}
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        )}
        <input
          data-es-search=""
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
          placeholder="Search entries"
          aria-label="Search this month"
          style={{
            width: "100%",
            height: 50,
            boxSizing: "border-box",
            padding: "0 16px",
            borderRadius: 14,
            border: "1.5px solid var(--rule)",
            outline: "none",
            background: "var(--card)",
            color: "var(--ink)",
            fontSize: 15,
            fontWeight: 500,
          }}
        />
      </div>

      {used.length > 1 && (
        <div
          className="es-scroll"
          style={{ display: "flex", alignItems: "flex-end", gap: 8, overflowX: "auto", padding: "16px 24px 12px" }}
        >
          {used.map((c) => {
            const on = picked.has(c.id);
            const t = TICKET_SMALL;
            return (
              <span key={c.id} style={{ position: "relative", flex: "none", display: "inline-flex" }}>
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: 0,
                    transform: `translateY(${on ? t.lift : t.lift - 1}px)`,
                    background: "var(--chip-shadow)",
                    borderRadius: t.radius,
                    // Every ticket sits off the paper, picked or not — only
                    // the depth differs, so the row reads as one set.
                    opacity: on ? 1 : 0.55,
                    ...ticketStub(t.bite),
                  }}
                />
                <button
                  type="button"
                  className="es-btn es-chip es-display"
                  onClick={() => {
                    toggle(c.id);
                    reset();
                  }}
                  aria-pressed={on}
                  style={{
                    position: "relative",
                    height: t.h,
                    padding: `0 ${t.pad}px`,
                    borderRadius: t.radius,
                    // Off tickets carry the category's colour as text on
                    // paper; on tickets invert. No border — the mask cuts
                    // one open at each notch, which looks like a defect.
                    background: on ? ledger.colors[c.id] : "var(--card)",
                    color: on ? "var(--on-cat)" : `color-mix(in srgb, var(--ink) var(--cat-lift, 0%), ${ledger.colors[c.id]})`,
                    fontSize: t.font,
                    fontWeight: 700,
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
      )}

      <div
        className="es-pad"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: 12,
          marginTop: 6,
        }}
      >
        <span className="es-mono" style={{ fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)" }}>
          {filtered.length} {filtered.length === 1 ? "ENTRY" : "ENTRIES"}
          {(picked.size > 0 || query) && " MATCHING"}
        </span>
        <span className="es-display" style={{ fontSize: 20, letterSpacing: "-0.3px" }}>
          {formatCurrency(total)}
        </span>
      </div>

      {/* Two orders, not four. "Biggest this month" was unanswerable here:
          Overview's Stood out ranks by distance from a category's median,
          which is a different question. */}
      <div className="es-pad" style={{ display: "flex", gap: 6, marginTop: 12 }}>
        {([["recent", "Newest"], ["largest", "Largest"]] as const).map(([key, text]) => {
          const on = sort === key;
          return (
            <button
              key={key}
              type="button"
              className="es-btn es-press es-mono"
              onClick={() => {
                setSort(key);
                reset();
              }}
              aria-pressed={on}
              style={{
                height: 32,
                padding: "0 14px",
                borderRadius: 10,
                fontSize: 11,
                letterSpacing: "1px",
                background: on ? "var(--ink)" : "var(--card)",
                color: on ? "var(--paper)" : "var(--ink-3)",
                transition: "background .2s, color .2s",
              }}
            >
              {text.toUpperCase()}
            </button>
          );
        })}
      </div>

      {sort === "largest" && page.length > 0 ? (
        <section className="es-pad" style={{ marginTop: 14 }} aria-label="Largest first">
          <div className="es-perf" />
          <div style={{ background: "var(--card)", padding: "6px 16px 8px", borderRadius: "0 0 6px 6px" }}>
            {page.map((e, i) => (
              <Row
                key={e.id}
                expense={e}
                selected={e.id === selectedId}
                first={i === 0}
                withDate={`${new Date(ledger.year, ledger.month - 1, e.day).toLocaleString("en", { weekday: "short" }).toUpperCase()} ${e.day}`}
                ledger={ledger}
                formatCurrency={formatCurrency}
                onPick={onPick}
                onRepeat={onRepeat}
                onDelete={onDelete}
                hint={e.id === hintId}
                onHinted={hinted}
              />
            ))}
          </div>
        </section>
      ) : days.length === 0 ? (
        <p className="es-pad" style={{ marginTop: 26, fontSize: 15, lineHeight: 1.5, color: "var(--ink-3)" }}>
          {ledger.expenses.length === 0
            ? "Nothing logged this month."
            : "Nothing matches in this month."}
        </p>
      ) : (
        <div style={{ marginTop: 14 }}>
          {days.map((d, di) => {
            const over = ledger.dailyShare > 0 && d.total > ledger.dailyShare;
            return (
              <section
                key={d.day}
                aria-label={`${d.day} ${monthShort}`}
                className="es-pad"
                style={{
                  marginBottom: 14,
                  // Each day is its own torn-off slip rather than a band in
                  // one long roll. A stack of slips is easier to scan, gives
                  // the rows room to breathe, and lets each day arrive on
                  // its own as you scroll.
                  animation: "es-fade-up .5s cubic-bezier(.22,1,.36,1) backwards",
                  animationDelay: `${Math.min(0.4, di * 0.05).toFixed(2)}s`,
                }}
              >
                <div className="es-perf" />
                <div style={{ background: "var(--card)", padding: "6px 16px 8px", borderRadius: "0 0 6px 6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, paddingBottom: 8 }}>
                    <span className="es-mono" style={{ fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
                      {new Date(ledger.year, ledger.month - 1, d.day)
                        .toLocaleString("en", { weekday: "short" })
                        .toUpperCase()}{" "}
                      {d.day} {monthShort}
                    </span>
                    <span
                      className="es-mono"
                      style={{ fontSize: 13, fontWeight: 600, color: over ? "var(--over)" : "var(--ink)" }}
                    >
                      {formatCurrency(d.total)}
                    </span>
                  </div>

                  {/* The day against the daily share, on one scale shared by
                      every slip — so the dashed tick sits at the same place
                      all the way down and you can see which days blew it
                      without reading a single number. */}
                  {ledger.dailyShare > 0 && (
                    <div className="es-rule-track" style={{ marginBottom: 10 }}>
                      <span
                        className="es-rule"
                        style={{
                          width: `${Math.min(100, (d.total / scaleMax) * 100)}%`,
                          background: over ? "var(--over)" : "var(--ink)",
                          animationDelay: `${Math.min(0.45, 0.05 + di * 0.05).toFixed(2)}s`,
                        }}
                      />
                      <span className="es-mark" style={{ left: `${(ledger.dailyShare / scaleMax) * 100}%` }} />
                    </div>
                  )}

                  {d.items.map((e, ri) => (
                    <Row
                      key={e.id}
                      expense={e}
                      selected={e.id === selectedId}
                      first={ri === 0}
                      ledger={ledger}
                      formatCurrency={formatCurrency}
                      onPick={onPick}
                      onRepeat={onRepeat}
                      onDelete={onDelete}
                      hint={di === 0 && ri === 0 && hintId !== undefined}
                      onHinted={hinted}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {ordered.length > page.length && (
        <div className="es-pad" style={{ marginTop: 4 }}>
          <button
            type="button"
            className="es-btn es-press es-mono"
            onClick={() => setShown((n) => n + PAGE)}
            style={{ fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)" }}
          >
            + {ordered.length - page.length} MORE
          </button>
        </div>
      )}
      <OtherMonths
        query={deferredQuery}
        month={ledger.month}
        year={ledger.year}
        categoryName={ledger.categoryName}
        formatCurrency={formatCurrency}
      />
    </div>
  );
}
