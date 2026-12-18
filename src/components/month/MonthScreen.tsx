"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCurrency } from "@/hooks/useCurrency";
import { useUIStore } from "@/stores/uiStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useExpenses } from "@/hooks/useExpenses";
import { HomeDock } from "@/components/home/HomeDock";
import { HomeToast } from "@/components/home/HomeToast";
import { MORPH_CLOSE_MS, MorphExpenseForm, type FormDraft, type FormLedger, type FormSeed } from "@/components/home/MorphExpenseForm";
import type { Expense } from "@/types";

import { useMonthLedger } from "./useMonthLedger";
import { MonthSpine } from "./MonthSpine";
import { MonthForecastLine } from "./MonthForecastLine";
import { MonthTips } from "./MonthTips";
import { CategoryLedger } from "./CategoryLedger";
import { HadChose } from "./HadChose";
import { MonthCard } from "@/components/close/MonthCard";
import { StoodOut } from "./StoodOut";
import { MonthRidge } from "./MonthRidge";
import { MonthReceipt } from "./MonthReceipt";
import { MonthSkeleton } from "./MonthSkeleton";
import { MonthDesk } from "./MonthDesk";
import { EntryInspector } from "./EntryInspector";
import { useLayoutTier, useStandingDock } from "@/hooks/useLayoutTier";
import "@/components/paper/paper.css";

/** Sections lift in one after another, so the page assembles rather than
 *  appearing whole — the same arrival Home gives its header and chips. */
function Arrive({ at, children }: { at: number; children: React.ReactNode }) {
  return (
    <div style={{ animation: "es-fade-up .5s cubic-bezier(.22,1,.36,1) backwards", animationDelay: `${(at * 0.07).toFixed(2)}s` }}>
      {children}
    </div>
  );
}

// The morph's own fold-back time, so this can't drift from its CSS.
const CLOSE_MS = MORPH_CLOSE_MS;
const TOAST_MS = 4000;

type Segment = "overview" | "all";

export function MonthScreen() {
  usePageTitle("Month");
  const ledger = useMonthLedger();
  // A finished month has a card; the one you are in does not, yet.
  const todayNow = new Date();
  const monthIsClosed = ledger.year * 12 + ledger.month < todayNow.getFullYear() * 12 + todayNow.getMonth() + 1;
  const { formatCurrency, symbol } = useCurrency();
  const { currentMonth, currentYear, setMonth } = useUIStore();
  const { updateExpense, deleteExpense, addExpense } = useExpenses(currentMonth, currentYear);

  const [segment, setSegment] = useState<Segment>("overview");
  const [card, setCard] = useState(false);
  /** An iPad wide enough for the standing dock: the hill and the strip. */
  const standing = useStandingDock();
  // The hill reads at any iPad width, portrait included; the entry
  // inspector needs the standing dock's room.
  const roomy = useLayoutTier() !== "phone";
  /** All entries on an iPad: the entry shown in the inspector. */
  const [inspect, setInspect] = useState<string | null>(null);
  const closeInspector = useCallback(() => setInspect(null), []);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [toast, setToast] = useState<{ text: string; color: string; undo: Expense | null } | null>(null);
  const [seed, setSeed] = useState<FormSeed | null>(null);
  const [open, setOpen] = useState(false);
  const seedNonce = useRef(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const flash = useCallback((text: string, color: string, undo: Expense | null) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, color, undo });
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const closeForm = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(false);
    closeTimer.current = setTimeout(() => setSeed(null), CLOSE_MS);
  }, []);

  // Editing works the same way it does on Home: the row you tapped becomes
  // the form. Every list on this screen marks its rows with data-es-origin,
  // so the same component handles all of them.
  const handleEdit = useCallback(
    (expense: Expense, el: HTMLElement) => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      seedNonce.current += 1;
      setSeed({
        nonce: seedNonce.current,
        origin: `ROW-${expense.id}`,
        category: expense.category,
        amount: String(expense.amount),
        remark: expense.remark ?? "",
        day: expense.day,
        month: expense.month,
        year: expense.year,
        editId: expense.id,
        label: `${expense.remark || ledger.categoryName(expense.category)}   ${formatCurrency(expense.amount)}`,
        radius: Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 4,
        onPaper: true,
      });
      // One render opens it: the form itself draws the panel shut over
      // the origin first and lets it grow a frame later.
      setOpen(true);
    },
    [ledger, formatCurrency],
  );

  // Add spend stays live on this screen too — it is in the dock on every
  // page, and a dead button there would be worse than no button.
  const handleAdd = useCallback(
    (el: HTMLElement) => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      const now = new Date();
      seedNonce.current += 1;
      setSeed({
        nonce: seedNonce.current,
        origin: "ADD",
        category: ledger.categories.find((c) => ledger.meta.some((m) => m.id === c.category))?.category ?? ledger.meta[0]?.id ?? "",
        amount: "0",
        remark: "",
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        label: "+",
        radius: Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 14,
        onPaper: true,
      });
      // One render opens it: the form itself draws the panel shut over
      // the origin first and lets it grow a frame later.
      setOpen(true);
    },
    [ledger],
  );

  const handleSave = useCallback(
    async (draft: FormDraft, editId?: string) => {
      const color = ledger.colors[draft.category] ?? "var(--ink)";
      closeForm();
      try {
        if (editId) {
          await updateExpense(editId, {
            category: draft.category,
            amount: draft.amount,
            remark: draft.remark,
            day: draft.day,
            month: draft.month,
            year: draft.year,
          });
          flash(`Updated · ${formatCurrency(draft.amount)}`, color, null);
        } else {
          await addExpense({
            category: draft.category,
            amount: draft.amount,
            remark: draft.remark,
            day: draft.day,
            month: draft.month,
            year: draft.year,
          });
          flash(
            `Logged ${formatCurrency(draft.amount)} to ${ledger.categoryName(draft.category)}`,
            color,
            null,
          );
        }
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not save that.", "var(--over)", null);
      }
    },
    [closeForm, updateExpense, addExpense, flash, formatCurrency, ledger],
  );

  const handleDelete = useCallback(
    async (editId: string) => {
      const expense = ledger.expenses.find((e) => e.id === editId);
      closeForm();
      if (!expense) return;
      try {
        await deleteExpense(editId);
        flash(
          `Deleted ${formatCurrency(expense.amount)} · ${expense.remark || ledger.categoryName(expense.category)}`,
          "var(--deleted)",
          expense,
        );
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not delete that.", "var(--over)", null);
      }
    },
    [ledger, closeForm, deleteExpense, flash, formatCurrency],
  );

  // Swiping a row repeats it onto today, the same meaning the repeat chip
  // has on Home.
  const handleRepeat = useCallback(
    async (e: Expense) => {
      const now = new Date();
      try {
        await addExpense({
          category: e.category,
          amount: e.amount,
          remark: e.remark,
          day: now.getDate(),
          month: now.getMonth() + 1,
          year: now.getFullYear(),
        });
        flash(
          `Logged ${formatCurrency(e.amount)} to ${e.remark || ledger.categoryName(e.category)}`,
          ledger.colors[e.category] ?? "var(--ink)",
          null,
        );
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not repeat that.", "var(--over)", null);
      }
    },
    [addExpense, flash, formatCurrency, ledger],
  );

  const handleSwipeDelete = useCallback(
    async (e: Expense) => {
      try {
        await deleteExpense(e.id);
        flash(
          `Deleted ${formatCurrency(e.amount)} · ${e.remark || ledger.categoryName(e.category)}`,
          "var(--deleted)",
          e,
        );
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not delete that.", "var(--over)", null);
        // Re-thrown so the torn strip knows to come back.
        throw err;
      }
    },
    [deleteExpense, flash, formatCurrency, ledger],
  );

  const handleUndo = useCallback(async () => {
    const e = toast?.undo;
    if (!e) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(null);
    try {
      await addExpense({
        category: e.category,
        amount: e.amount,
        remark: e.remark,
        day: e.day,
        month: e.month,
        year: e.year,
        isRecurring: e.isRecurring,
        recurringId: e.recurringId,
      });
    } catch {
      flash("Could not undo that.", "var(--over)", null);
    }
  }, [toast, addExpense, flash]);

  const shiftMonth = useCallback(
    (delta: number) => {
      let m = currentMonth + delta;
      let y = currentYear;
      while (m > 12) { m -= 12; y += 1; }
      while (m < 1) { m += 12; y -= 1; }
      setMonth(m, y);
    },
    [currentMonth, currentYear, setMonth],
  );

  const morphingOrigin = seed && !open ? seed.origin : null;

  // Free = headroom after committed payments (negative when over) — the
  // same figure Home's daily number is built on.
  const formLedger: FormLedger = {
    month: ledger.month,
    year: ledger.year,
    free: ledger.spine.headroom - ledger.spine.overBy,
    daysRemaining: ledger.forecast.remainingDays,
    daysCounted: ledger.forecast.spendDays,
    categories: ledger.meta,
    colors: ledger.colors,
    categoryName: ledger.categoryName,
  };

  return (
    <div className="es-home">
      <div className={roomy ? "es-sheet es-month" : "es-sheet"}>
        {roomy ? (
          <header
            className="es-pad"
            style={{
              paddingTop: `calc(26px + env(safe-area-inset-top, 0px))`,
              display: "flex",
              alignItems: "flex-end",
              // With an entry open beside it the row is narrow: the tabs and
              // arrows move under the month instead of running under the panel.
              flexWrap: "wrap",
              gap: 14,
              animation: "es-fade-up .5s ease-out backwards",
            }}
          >
            <h1 className="es-display" style={{ margin: 0, fontSize: "clamp(36px, 9vh, 56px)", lineHeight: 0.9, letterSpacing: "-1.2px" }}>
              {new Date(ledger.year, ledger.month - 1, 1).toLocaleString("en", { month: "long" })}
            </h1>
            <span className="es-display" style={{ fontSize: 26, color: "var(--edge)", paddingBottom: 3 }}>
              {ledger.year}
            </span>
            <span style={{ flex: 1 }} />
            {/* The tabs and both arrows move as one: on a narrow row they wrap
                under the month together, never one arrow on a line of its own. */}
            <span style={{ display: "flex", alignItems: "center", gap: 10, flex: "none", marginLeft: "auto" }}>
              <SegmentTabs segment={segment} onChange={setSegment} compact />
              <button
                type="button"
                className="es-btn es-press"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                style={{ width: 44, height: 44, borderRadius: 14, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 18, flex: "none" }}
              >
                ‹
              </button>
              <button
                type="button"
                className="es-btn es-press"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                style={{ width: 44, height: 44, borderRadius: 14, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 18, flex: "none" }}
              >
                ›
              </button>
            </span>
          </header>
        ) : (
        <header
          className="es-pad"
          style={{
            paddingTop: `calc(20px + env(safe-area-inset-top, 0px))`,
            display: "flex",
            alignItems: "center",
            gap: 10,
            animation: "es-fade-up .5s ease-out backwards",
          }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 650, letterSpacing: "-0.3px" }}>
              {ledger.label}
            </h1>
            <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
              {ledger.daysInMonth} DAYS · {ledger.expenses.length}{" "}
              {ledger.expenses.length === 1 ? "ENTRY" : "ENTRIES"}
            </span>
          </span>
          <button
            type="button"
            className="es-btn es-press"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            style={{ width: 36, height: 36, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 16, flex: "none" }}
          >
            ‹
          </button>
          <button
            type="button"
            className="es-btn es-press"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            style={{ width: 36, height: 36, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 16, flex: "none", marginRight: 44 }}
          >
            ›
          </button>
        </header>

        )}

        {/* Two readings of the same month: its shape, or every line of it. */}
        {!roomy && (
        <div className="es-pad" style={{ marginTop: 16 }}>
          <SegmentTabs segment={segment} onChange={setSegment} />
        </div>
        )}

        {!mounted || ledger.loading ? (
          // Not "no expenses" — "not read yet". Changing month re-runs the
          // query, and the hook resets to an empty array while it is in
          // flight, which the empty state used to report as fact.
          <MonthSkeleton rows={segment === "all" ? 5 : 4} />
        ) : ledger.expenses.length === 0 ? (
          // One clear empty state beats six sections each reporting that
          // they have nothing to show.
          <div className="es-pad" style={{ marginTop: 40, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
            <span className="es-display" style={{ fontSize: 28, lineHeight: 1.1, letterSpacing: "-0.8px" }}>
              Nothing logged in
              <br />
              {ledger.label} yet.
            </span>
            <p style={{ margin: 0, fontSize: 14, color: "var(--ink-3)", maxWidth: 300 }}>
              Log a spend and this fills in: where it went, how each week
              compares, and where the month is heading.
            </p>
          </div>
        ) : segment === "overview" && roomy ? (
          <MonthDesk
            ledger={ledger}
            formatCurrency={formatCurrency}
            onPick={handleEdit}
            onPickMonth={setMonth}
            onCard={monthIsClosed && ledger.budget > 0 ? () => setCard(true) : undefined}
          />
        ) : segment === "overview" ? (
          <>
            <Arrive at={0}>
              {currentMonth === new Date().getMonth() + 1 && currentYear === new Date().getFullYear() && ledger.budget > 0 && ledger.forecast.remainingDays > 0 && (() => {
                const gap = Math.round(ledger.budget - ledger.forecast.projected);
                const under = gap >= 0;
                return (
                  <div className="es-pad" style={{ margin: "6px 0 18px" }}>
                    <p className="es-mono" style={{ margin: 0, fontSize: 12, letterSpacing: 1.5, textTransform: "uppercase", color: "var(--ink-3)" }}>
                      At this pace, you finish
                    </p>
                    <p className="es-display" style={{ margin: "4px 0 0", fontSize: 64, lineHeight: 1, letterSpacing: "-2px", color: under ? "var(--ok)" : "var(--over)" }}>
                      {formatCurrency(Math.abs(gap))}
                    </p>
                    <p className="es-display" style={{ margin: "8px 0 0", fontSize: 26, letterSpacing: "-0.5px" }}>
                      {under ? "under budget." : "over budget."}
                    </p>
                  </div>
                );
              })()}
              <MonthSpine ledger={ledger} formatCurrency={formatCurrency} />
              <MonthForecastLine ledger={ledger} formatCurrency={formatCurrency} />
              {monthIsClosed && ledger.budget > 0 && (
                <div className="es-pad" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="es-btn es-press"
                    onClick={() => setCard(true)}
                    style={{ height: 40, padding: "0 14px", borderRadius: 12, border: "1px solid var(--edge)", fontSize: 13.5, fontWeight: 650 }}
                  >
                    {ledger.label.split(" ")[0]}&apos;s card →
                  </button>
                </div>
              )}
            </Arrive>
            <Arrive at={1}>
              <MonthTips tips={ledger.tips} />
            </Arrive>
            <Arrive at={2}>
              <CategoryLedger ledger={ledger} formatCurrency={formatCurrency} onPick={handleEdit} />
              <HadChose ledger={ledger} formatCurrency={formatCurrency} />
            </Arrive>
            <Arrive at={3}>
              <StoodOut ledger={ledger} formatCurrency={formatCurrency} onPick={handleEdit} />
            </Arrive>
            <Arrive at={4}>
              <MonthRidge ledger={ledger} formatCurrency={formatCurrency} onPick={setMonth} />
            </Arrive>
            <div style={{ height: 24 }} />
          </>
        ) : (
          standing ? (
            <div className="es-entries-desk">
              <div style={{ flex: 1, minWidth: 0 }}>
                <MonthReceipt
                  ledger={ledger}
                  formatCurrency={formatCurrency}
                  // Tapping the open entry again puts it away.
                  onPick={(e) => setInspect((cur) => (cur === e.id ? null : e.id))}
                  onRepeat={handleRepeat}
                  onDelete={handleSwipeDelete}
                  selectedId={inspect}
                />
              </div>
              <EntryInspector
                ledger={ledger}
                expense={ledger.expenses.find((e) => e.id === inspect && !e.deletedAt) ?? null}
                symbol={symbol}
                onSave={(draft, id) => void handleSave(draft, id)}
                onDelete={(e) => {
                  setInspect(null);
                  void handleSwipeDelete(e);
                }}
                onClose={closeInspector}
              />
            </div>
          ) : (
            <MonthReceipt
              ledger={ledger}
              formatCurrency={formatCurrency}
              onPick={handleEdit}
              onRepeat={handleRepeat}
              onDelete={handleSwipeDelete}
            />
          )
        )}
      </div>

      {toast && (
        <HomeToast text={toast.text} color={toast.color} onUndo={toast.undo ? handleUndo : undefined} />
      )}

      {card && <MonthCard month={ledger.month} year={ledger.year} onClose={() => setCard(false)} />}

      <HomeDock morphingOrigin={morphingOrigin} onAdd={handleAdd} />

      <MorphExpenseForm
        seed={seed}
        open={open}
        ledger={formLedger}
        symbol={symbol}
        formatCurrency={formatCurrency}
        onClose={closeForm}
        onSave={handleSave}
        onDelete={handleDelete}
      />
    </div>
  );
}

/** Overview or every entry: the same two tabs on a phone (full width,
 *  under the title) and an iPad (beside the month arrows). */
function SegmentTabs({ segment, onChange, compact = false }: { segment: Segment; onChange: (s: Segment) => void; compact?: boolean }) {
  return (
    <div role="tablist" aria-label="Month view" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: "var(--card)" }}>
      {([["overview", "Overview"], ["all", "All entries"]] as const).map(([key, label]) => {
        const on = segment === key;
        return (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={on}
            className="es-btn es-press"
            onClick={() => onChange(key)}
            style={{
              flex: compact ? "none" : 1,
              height: compact ? 36 : 38,
              padding: compact ? "0 18px" : undefined,
              borderRadius: 10,
              display: "grid",
              placeItems: "center",
              fontSize: 14,
              fontWeight: 650,
              background: on ? "var(--ink)" : "transparent",
              color: on ? "var(--paper)" : "var(--ink-3)",
              transition: "background .2s, color .2s",
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
