"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useRecurringExpenses, type AutoLogged } from "@/hooks/useRecurringExpenses";
import { sumMoney } from "@/lib/money";
import { useNotifications } from "@/hooks/useNotifications";
import { useCurrency } from "@/hooks/useCurrency";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useUIStore } from "@/stores/uiStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAuth } from "@/components/providers/AuthProvider";
import type { CategoryId, Expense } from "@/types";

import { useHomeLedger } from "./useHomeLedger";
import { HeroOdometer } from "./HeroOdometer";
import { BubbleCalendar } from "./BubbleCalendar";
import { DayReceipt } from "./DayReceipt";
import { QuickLogRow } from "./QuickLogRow";
import { ComingUp } from "./ComingUp";
import { LogAgain } from "./LogAgain";
import { MonthPeek } from "./MonthPeek";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { HomeDock } from "./HomeDock";
import { MonthBadge } from "./MonthBadge";
import { HomeToast } from "./HomeToast";
import { HomeSlipCard } from "./HomeSlipCard";
import { useHomeSlip } from "./useHomeSlip";
import { MonthCard } from "@/components/close/MonthCard";
import { MORPH_CLOSE_MS, MorphExpenseForm, type FormDraft, type FormSeed } from "./MorphExpenseForm";
import { FIRST_RUN_EVENT } from "@/components/welcome/FirstRun";
import { AffordSheet, type AskDraft } from "@/components/afford/AffordSheet";
import { YearSlip } from "./YearSlip";
import "@/components/paper/paper.css";

/** How long the close animation runs before the panel is hidden again. */
// The morph's own fold-back time, so this can't drift from its CSS.
const CLOSE_MS = MORPH_CLOSE_MS;
// Long enough to read and reach Undo with one thumb, or with VoiceOver.
const TOAST_MS = 7000;

type Undo =
  | { kind: "add"; id: string }
  | { kind: "delete"; expense: Expense }
  | { kind: "edit"; id: string; before: Partial<Expense> };

interface ToastState {
  text: string;
  color: string;
  undo: Undo | null;
}

export function HomeScreen() {
  usePageTitle("Today");
  const ledger = useHomeLedger();
  const { addExpense, updateExpense, deleteExpense } = ledger;
  const { formatCurrency, symbol } = useCurrency();
  const { currentMonth, currentYear, setMonth } = useUIStore();
  const { syncStatus } = useSyncStatus();
  const isOnline = useOnlineStatus();
  const { user } = useAuth();

  // Both of these ran on the old dashboard and have to keep running here,
  // because Home is the screen people land on: the first auto-logs recurring
  // expenses when they fall due, the second owns the push subscription
  // lifecycle. It is given the month on screen but only acts on the real
  // current one, so paging through months never re-sends anything.
  useNotifications(currentMonth, currentYear);

  // SSR renders with no workspace, so hold the first paint until the client
  // has data — otherwise the odometer rolls to 0 and then jumps.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [showMonth, setShowMonth] = useState(false);
  const [mode, setMode] = useState<"day" | "month">("day");
  /** An iPad wide enough for the standing dock: Today goes two-up. */
  const tier = useLayoutTier();
  const standing = tier === "desk" || tier === "wide";
  const [selected, setSelected] = useState(0);
  const [selectNonce, setSelectNonce] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [seed, setSeed] = useState<FormSeed | null>(null);
  const [open, setOpen] = useState(false);
  /** "Should I?" — the amount on the form, asked of the month instead of logged. */
  const [asking, setAsking] = useState<(AskDraft & { draft: FormDraft }) | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  // Default the receipt to today (or the last day of a month already past).
  const fallbackDay = ledger.today || 1;
  useEffect(() => {
    setSelected(fallbackDay);
  }, [fallbackDay, currentMonth, currentYear]);

  const day = selected || fallbackDay;

  const flash = useCallback((text: string, color: string, undo: Undo | null) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, color, undo });
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  // Recurring payments log themselves when they fall due; say which, by
  // name, in the same toast every other log uses — a count ("Applied 2
  // recurring expenses") told nobody what had just left their budget.
  const ledgerRef = useRef(ledger);
  useEffect(() => {
    ledgerRef.current = ledger;
  }, [ledger]);
  const onAutoLogged = useCallback(
    (items: AutoLogged[]) => {
      const l = ledgerRef.current;
      const first = items[0];
      const name = first.remark?.trim() || l.categoryName(first.category);
      const text =
        items.length === 1
          ? `${name} ${formatCurrency(Math.round(first.amount))} logged — it was due${first.day === new Date().getDate() ? " today" : ""}`
          : `${items.length} repeating payments logged · ${formatCurrency(Math.round(sumMoney(items.map((i) => i.amount))))}`;
      flash(text, l.colors[first.category] ?? "var(--ink-3)", null);
    },
    [flash, formatCurrency],
  );
  useRecurringExpenses(currentMonth, currentYear, onAutoLogged);

  const { slip, dismiss: dismissSlip } = useHomeSlip(ledger.expenses);
  const router = useRouter();

  // ── opening and closing the form ──────────────────────────────

  const seedNonce = useRef(0);

  const openForm = useCallback(
    (next: Omit<FormSeed, "nonce">) => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      seedNonce.current += 1;
      setSeed({ ...next, nonce: seedNonce.current });
      setOpen(false);
      // Two frames: one for the panel to mount clipped to the origin, the
      // next to flip it open so the browser animates between them.
      requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    },
    [],
  );

  const closeForm = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(false);
    closeTimer.current = setTimeout(() => setSeed(null), CLOSE_MS);
  }, []);

  const originOf = useCallback((el: HTMLElement) => {
    const radius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12;
    return radius;
  }, []);

  const handlePickCategory = useCallback(
    (category: CategoryId, el: HTMLElement) => {
      const now = new Date();
      openForm({
        origin: `CAT-${category}`,
        category,
        amount: "0",
        remark: "",
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        label: ledger.categoryName(category),
        radius: originOf(el),
        onPaper: false,
      });
    },
    [openForm, ledger, originOf],
  );

  const handleAdd = useCallback(
    (el: HTMLElement) => {
      const now = new Date();
      const category = ledger.suggested ?? ledger.categories[0]?.id ?? "";
      openForm({
        origin: "ADD",
        category,
        amount: "0",
        remark: "",
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        label: "+",
        radius: originOf(el),
        onPaper: true,
      });
    },
    [openForm, ledger, originOf],
  );

  // The home-screen shortcut "Log a spend" and ⌘N from another screen both
  // arrive as /?action=add: open the form, then drop the flag so going
  // back does not open it again.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("action") !== "add") return;
    window.history.replaceState(null, "", window.location.pathname);
    const t = setTimeout(() => {
      document.querySelector<HTMLElement>('button[aria-label="Log a spend"]')?.click();
    }, 400);
    return () => clearTimeout(t);
  }, []);

  const handleEdit = useCallback(
    (expense: Expense, el: HTMLElement) => {
      openForm({
        origin: `ROW-${expense.id}`,
        category: expense.category,
        amount: String(expense.amount),
        remark: expense.remark ?? "",
        day: expense.day,
        month: expense.month,
        year: expense.year,
        editId: expense.id,
        label: `${expense.remark || ledger.categoryName(expense.category)}   ${formatCurrency(expense.amount)}`,
        radius: originOf(el),
        onPaper: true,
      });
    },
    [openForm, ledger, formatCurrency, originOf],
  );

  // ── writing ───────────────────────────────────────────────────

  const handleSave = useCallback(
    async (draft: FormDraft, editId?: string) => {
      const color = ledger.colors[draft.category] ?? "var(--ink)";
      const name = ledger.categoryName(draft.category);
      closeForm();

      try {
        if (editId) {
          const before = ledger.expenses.find((e) => e.id === editId);
          await updateExpense(editId, {
            category: draft.category,
            amount: draft.amount,
            remark: draft.remark,
            day: draft.day,
            month: draft.month,
            year: draft.year,
          });
          flash(
            `Updated · ${formatCurrency(draft.amount)}`,
            color,
            before
              ? {
                  kind: "edit",
                  id: editId,
                  before: {
                    category: before.category,
                    amount: before.amount,
                    remark: before.remark,
                    day: before.day,
                    month: before.month,
                    year: before.year,
                  },
                }
              : null,
          );
        } else {
          const id = await addExpense({
            category: draft.category,
            amount: draft.amount,
            remark: draft.remark,
            day: draft.day,
            month: draft.month,
            year: draft.year,
          });
          if (draft.month === currentMonth && draft.year === currentYear) {
            setSelected(draft.day);
            setSelectNonce((n) => n + 1);
          }
          flash(`Logged ${formatCurrency(draft.amount)} to ${name}`, color, { kind: "add", id });
        }
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not save that.", "var(--over)", null);
      }
    },
    [ledger, closeForm, updateExpense, addExpense, flash, formatCurrency, currentMonth, currentYear],
  );

  const handleAsk = useCallback(
    (draft: FormDraft) => {
      closeForm();
      setAsking({
        amount: draft.amount,
        category: draft.category,
        remark: draft.remark,
        label: ledger.categoryName(draft.category),
        draft,
      });
    },
    [closeForm, ledger],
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
          { kind: "delete", expense },
        );
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not delete that.", "var(--over)", null);
      }
    },
    [ledger, closeForm, deleteExpense, flash, formatCurrency],
  );

  const handleRepeat = useCallback(
    async (source: Expense) => {
      const now = new Date();
      const color = ledger.colors[source.category] ?? "var(--ink)";
      try {
        const id = await addExpense({
          category: source.category,
          amount: source.amount,
          remark: source.remark,
          day: now.getDate(),
          month: now.getMonth() + 1,
          year: now.getFullYear(),
        });
        setSelected(now.getDate());
        setSelectNonce((n) => n + 1);
        flash(
          `Logged ${formatCurrency(source.amount)} to ${source.remark || ledger.categoryName(source.category)}`,
          color,
          { kind: "add", id },
        );
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not save that.", "var(--over)", null);
      }
    },
    [ledger, addExpense, flash, formatCurrency],
  );

  const handleUndo = useCallback(async () => {
    const u = toast?.undo;
    if (!u) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(null);
    try {
      if (u.kind === "add") await deleteExpense(u.id);
      else if (u.kind === "edit") await updateExpense(u.id, u.before);
      else {
        const e = u.expense;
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
      }
    } catch {
      flash("Could not undo that.", "var(--over)", null);
    }
  }, [toast, deleteExpense, updateExpense, addExpense, flash]);

  // ── header ────────────────────────────────────────────────────

  const headline = useMemo(() => {
    const d = new Date(currentYear, currentMonth - 1, ledger.today || 1);
    return ledger.isCurrentMonth
      ? d.toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" })
      : d.toLocaleDateString("en", { month: "long", year: "numeric" });
  }, [currentMonth, currentYear, ledger.today, ledger.isCurrentMonth]);

  const subline = useMemo(() => {
    const name = new Date(currentYear, currentMonth - 1, 1).toLocaleString("en", { month: "long" }).toUpperCase();
    return ledger.isCurrentMonth
      ? `${name} · DAY ${ledger.today} OF ${ledger.daysInMonth}`
      : `${name} ${currentYear} · ${ledger.daysInMonth} DAYS`;
  }, [currentMonth, currentYear, ledger.today, ledger.daysInMonth, ledger.isCurrentMonth]);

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
  // Sync is only worth a word when it isn't working. Saying "SYNCED" on a
  // screen that is, by definition, synced almost all the time spends the
  // corner on nothing — and it collided with the profile avatar.
  const syncTrouble = !isOnline
    ? { text: "OFFLINE", dot: "var(--over)" }
    : syncStatus === "error"
      ? { text: "SYNC ERROR", dot: "var(--over)" }
      : syncStatus === "syncing"
        ? { text: "SYNCING", dot: "var(--ink-4)" }
        : null;

  // A first-run screen rather than an odometer rolling to zero: with no
  // budget there is no "per day" figure to show, and that is the one number
  // the rest of the screen is built on.
  const needsBudget = mounted && ledger.budget <= 0;

  const flipLabel = mode === "day" ? "Show the month's remaining amount" : "Show the daily amount";
  const heroValue = mode === "day" ? ledger.perDay : ledger.free;
  const heroCaption =
    mode === "day"
      ? ledger.daysRemaining > 0
        ? `a day, for the next ${ledger.daysRemaining} ${ledger.daysRemaining === 1 ? "day" : "days"}`
        : "left for the last day"
      : ledger.committedToCome > 0
        ? `free after ${formatCurrency(ledger.committedToCome)} of bills to come`
        : `left of ${formatCurrency(ledger.budget)} this month`;

  return (
    <div className="es-home">
      <div className="es-sheet es-today">
        <div className="es-today-main">
        <header
          className="es-pad"
          style={{
            paddingTop: `calc(20px + env(safe-area-inset-top, 0px))`,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            animation: "es-fade-up .5s ease-out backwards",
          }}
        >
          <h1 style={{ margin: 0 }}>
          <button
            type="button"
            className="es-btn es-press"
            onClick={() => setShowMonth((v) => !v)}
            aria-expanded={showMonth}
            aria-label="Choose month"
            style={{ display: "flex", flexDirection: "column", gap: 3 }}
          >
            <span style={{ fontSize: 17, fontWeight: 650, letterSpacing: "-0.3px" }}>{headline}</span>
            <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
              {subline} ▾
            </span>
          </button>
          </h1>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
            {syncTrouble && (
              <span
                role="status"
                className="es-mono"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  color: "var(--ink-3)",
                  flex: "none",
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: syncTrouble.dot }} />
                {syncTrouble.text}
              </span>
            )}
            {/* The mark, kept: where the launch splash's ring lands. */}
            <span className="es-phone-only">
            <MonthBadge month={currentMonth} year={currentYear} today={ledger.today || 1} daysInMonth={ledger.daysInMonth} />
            </span>
          </div>
        </header>

        {showMonth && (
          <div
            className="es-pad"
            style={{
              marginTop: 10,
              display: "flex",
              alignItems: "center",
              gap: 8,
              animation: "es-fade-up .3s ease-out backwards",
            }}
          >
            <button
              type="button"
              className="es-btn es-press"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              style={{ width: 36, height: 36, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 16 }}
            >
              ‹
            </button>
            <span style={{ flex: 1, textAlign: "center", fontSize: 14, fontWeight: 600 }}>
              {new Date(currentYear, currentMonth - 1, 1).toLocaleString("en", { month: "long", year: "numeric" })}
            </span>
            <button
              type="button"
              className="es-btn es-press"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              style={{ width: 36, height: 36, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 16 }}
            >
              ›
            </button>
          </div>
        )}

        {needsBudget ? (
          <div
            className="es-pad"
            style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}
          >
            <span className="es-display" style={{ fontSize: 34, lineHeight: 1.05, letterSpacing: "-1px" }}>
              How much can you
              <br />
              spend this month?
            </span>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(FIRST_RUN_EVENT))}
              className="es-btn es-press"
              style={{
                height: 44,
                padding: "0 18px",
                borderRadius: 13,
                background: "var(--ink)",
                color: "var(--paper)",
                fontSize: 15,
                fontWeight: 650,
                display: "grid",
                placeItems: "center",
                textDecoration: "none",
              }}
            >
              Set up the number
            </button>
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-3)" }}>
              {user?.name ? `${user.name}, once` : "Once"} there&apos;s a budget, this screen shows what you can
              spend a day for the rest of the month.
            </p>
          </div>
        ) : (
          <div className="es-pad" style={{ marginTop: 18 }}>
            <HeroOdometer
              value={mounted ? heroValue : 0}
              symbol={symbol}
              caption={heroCaption}
              onFlip={() => setMode((m) => (m === "day" ? "month" : "day"))}
              flipLabel={flipLabel}
            />
          </div>
        )}

        {slip && slip.kind === "nudge" && !needsBudget && ledger.isCurrentMonth && (
          <HomeSlipCard
            key={slip.key}
            slip={slip}
            formatCurrency={formatCurrency}
            onDismiss={dismissSlip}
            onOpenMonth={(m, y) => {
              setMonth(m, y);
              router.push("/analytics");
            }}
          />
        )}

        {mounted && !needsBudget && ledger.isCurrentMonth && slip?.kind !== "recap" && <YearSlip />}

        {slip && slip.kind === "recap" && !needsBudget && ledger.isCurrentMonth && (
          <MonthCard
            key={slip.key}
            month={slip.month}
            year={slip.year}
            onClose={() => dismissSlip(slip)}
            onSeeMonth={() => {
              setMonth(slip.month, slip.year);
              router.push("/analytics");
            }}
          />
        )}

        <BubbleCalendar
          ledger={ledger}
          selected={day}
          roomy={tier !== "phone"}
          onSelect={(d) => {
            setSelected(d);
            setSelectNonce((n) => n + 1);
          }}
          formatCurrency={formatCurrency}
        />
        </div>

        {/* On an iPad this is the right-hand column: the paper you are
            holding. On a phone the wrapper draws nothing and these simply
            follow the calendar, as they always have. */}
        <div className="es-today-side">
        <DayReceipt
          grow={tier === "phone"}
          ledger={ledger}
          day={day}
          nonce={selectNonce}
          loading={ledger.loading}
          morphingOrigin={morphingOrigin}
          onEdit={handleEdit}
          onEmptyAction={() => {
            const el = document.querySelector<HTMLElement>('[data-es-origin="ADD"]');
            if (el) handleAdd(el);
          }}
          formatCurrency={formatCurrency}
        />

        {/* The chips sit just above the dock, under the thumb. The slack
            between them and the calendar goes to the receipt, which grows
            into it — a taller page rather than a hole in the layout. */}
        {standing ? (
          <LogAgain ledger={ledger} onRepeat={handleRepeat} formatCurrency={formatCurrency} />
        ) : (
          <div style={{ paddingTop: 12 }}>
            <QuickLogRow
              ledger={ledger}
              morphingOrigin={morphingOrigin}
              onPick={handlePickCategory}
              onRepeat={handleRepeat}
              formatCurrency={formatCurrency}
            />
          </div>
        )}

        <ComingUp
          ledger={ledger}
          perDay={needsBudget || !ledger.isCurrentMonth ? null : ledger.perDay}
          onPick={(d) => {
            setSelected(d);
            setSelectNonce((n) => n + 1);
          }}
          formatCurrency={formatCurrency}
        />
        </div>

        {tier === "wide" && <MonthPeek formatCurrency={formatCurrency} />}
      </div>

      {toast && (
        <HomeToast
          text={toast.text}
          color={toast.color}
          onUndo={toast.undo ? handleUndo : undefined}
        />
      )}

      <HomeDock morphingOrigin={morphingOrigin} onAdd={handleAdd} />

      <MorphExpenseForm
        seed={seed}
        open={open}
        ledger={ledger}
        symbol={symbol}
        formatCurrency={formatCurrency}
        onClose={closeForm}
        onSave={handleSave}
        onDelete={handleDelete}
        onAsk={ledger.isCurrentMonth ? handleAsk : undefined}
      />

      <AffordSheet
        draft={asking}
        money={(n) => formatCurrency(Math.round(n))}
        onClose={() => setAsking(null)}
        onLog={() => {
          const a = asking;
          setAsking(null);
          if (a) void handleSave(a.draft);
        }}
      />
    </div>
  );
}
