"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useRecurringExpenses, type AutoLogged } from "@/hooks/useRecurringExpenses";
import { useNotifications } from "@/hooks/useNotifications";
import { useSettings } from "@/hooks/useSettings";
import {
  FIRST_QUESTION,
  SETUP_NO_RECURRING,
  afterCaption,
  markNumberDropped,
  numberDrop,
  ordinalDay,
  planStartMonth,
  readNumberDropped,
  readPendingBudget,
  readSpentAnswer,
  readStartMarker,
  setupCardState,
  showsFirstDays,
  spentAnswer,
  startShare,
  startShareNow,
} from "@/lib/onboarding";
import { monthKeyOf } from "@/lib/notificationDigest";
import { getPlannedByDay, getRecurringOccurrenceDays } from "@/lib/dayLedger";
import { mulMoney, subMoney, sumMoney } from "@/lib/money";
import { SUPPORTED_CURRENCIES } from "@/lib/utils";
import { fallbackCategory } from "@/lib/categories";
import { _getSnapshot as getSettingsSnapshot } from "@/hooks/settingsStore";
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
import { YearSlip } from "./YearSlip";
import { WishSlip } from "./WishSlip";
import { FinishSetupCard } from "./FinishSetupCard";
import { AllSetNote, FirstDaysHero } from "./FirstDays";
import { NumberDrops, type DropRow } from "./NumberDrops";
import { NumberCalc } from "@/components/paper/NumberCalc";
import { StartEstimate } from "./StartEstimate";
import { takeLaunchHint } from "@/lib/launch";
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
  const { formatCurrency, symbol, currency } = useCurrency();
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
  /** The one-time "number drops" page, with its numbers fixed as it opens. */
  const [drop, setDrop] = useState<{
    beforeFigure: string;
    afterFigure: string;
    before: string;
    after: string;
    rows: DropRow[];
    heading: string;
    total: string;
    sum: string;
  } | null>(null);

  const [seed, setSeed] = useState<FormSeed | null>(null);
  const [open, setOpen] = useState(false);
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
      // One render opens it: the form itself draws the panel shut over
      // the origin first and lets it grow a frame later.
      setOpen(true);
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
      // With no categories yet, a spend goes to Other (the built-in Miscellaneous) and can be moved later.
      const category = ledger.suggested ?? ledger.categories[0]?.id ?? fallbackCategory([]);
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
  // The sign-in answer is still waiting for the account: show its number, ask nothing.
  const waiting = useMemo(() => {
    if (!needsBudget) return null;
    const w = readPendingBudget(user?.id);
    if (!w || !(typeof w.salary === "number" && w.salary > 0)) return null;
    const m = SUPPORTED_CURRENCIES.find((c) => c.code === w.currency) ?? SUPPORTED_CURRENCIES[0];
    return {
      symbol: m.symbol,
      perDay: startShare({ income: w.salary, rules: [], now: new Date(), spentSoFar: spentAnswer(w.spentSoFar) }).perDay.toLocaleString(m.locale),
    };
  }, [needsBudget, user?.id]);
  // First days: until the first spend is written down, Today is the ring with
  // the number in it, the quick log and "Finish setting up", not the calendar.
  // On an iPad that is two columns (and three in landscape, see paper.css).
  const { settings: setupSettings, updateSettings: updateSetupSettings } = useSettings();
  const setupState = setupCardState(setupSettings);
  /** A cost was just saved in the card and "Done" is not tapped yet: the card is still open. */
  const [setupSession, setSetupSession] = useState(false);
  /** Each tap of the quick log's "+ Add your first category" opens the card's new-category field. */
  const [openCategoryNonce, setOpenCategoryNonce] = useState(0);
  const setupOpen = mounted && (setupState.show || setupSession);
  const manualEntries = ledger.expenses.filter((e) => !e.recurringId && !e.deletedAt).length;
  const firstDays = mounted && showsFirstDays({ due: setupState.due, isCurrentMonth: ledger.isCurrentMonth, hasBudget: !needsBudget && ledger.budget > 0, manualEntries });
  const setupSide = (firstDays || setupOpen) && tier !== "phone";
  /** The card sits in the right-hand column on an iPad, and under the quick log in the first days. */
  const cardInSide = setupSide || firstDays;
  const rulesNow = (setupSettings.recurringExpenses ?? []).filter((r) => r.active);

  const [showFlipHint] = useState(() => (typeof window === "undefined" ? false : takeLaunchHint()));
  const flipLabel = mode === "day" ? "Show the month's remaining amount" : "Show the daily amount";
  // Past the month's money the hero stops at 0 and says by how much, in words.
  const overBy = ledger.isCurrentMonth && ledger.free < 0 ? Math.round(-ledger.free) : 0;
  const overToday = mode === "day" && ledger.isCurrentMonth && overBy === 0 && ledger.leftToday < 0 ? -ledger.leftToday : 0;
  const heroValue = overBy > 0 || overToday > 0 ? 0 : mode === "day" ? (ledger.isCurrentMonth ? ledger.leftToday : ledger.perDay) : ledger.free;
  const monthLong = new Date(currentYear, currentMonth - 1, 1).toLocaleString("en", { month: "long" });
  // The month the app started from today: this month's own figure is an even-share estimate.
  const startMarkerNow = readStartMarker(setupSettings.dismissedRecurringSuggestions);
  const inStartMonth = ledger.isCurrentMonth && !!startMarkerNow && startMarkerNow.key === monthKeyOf(currentMonth, currentYear) && setupSettings.salary > 0;
  // With the answer to "since the 1st" when one is kept, so the receipt matches the stored figure.
  const startCalc = inStartMonth ? startShareNow(setupSettings, rulesNow) : null;
  const heroCaption =
    overBy > 0
      ? `${formatCurrency(overBy)} over · past ${new Date(currentYear, currentMonth - 1, 1).toLocaleString("en", { month: "long" })}'s ${formatCurrency(ledger.budget)}${ledger.daysCounted > 0 ? ` · ${ledger.daysCounted} day${ledger.daysCounted === 1 ? "" : "s"} to go` : ""}`
      : mode === "day" && ledger.isCurrentMonth
        ? overToday > 0
          ? `${formatCurrency(overToday)} past today's ${formatCurrency(ledger.allowanceToday)}`
          : ledger.daysCounted > 1
            ? `left today · ${ledger.daysCounted} days to go`
            : "left today · the last day"
      : mode === "day"
      ? ledger.daysCounted > 1
        ? `a day, for the next ${ledger.daysCounted} days`
        : "left for the last day"
      : ledger.committedToCome > 0
        ? `left this month, after ${formatCurrency(ledger.committedToCome)} of bills still to come`
        : startCalc
          ? `left of ${formatCurrency(ledger.budget)} for the rest of ${monthLong}`
          : `left of ${formatCurrency(ledger.budget)} this month`;

  const curMeta = SUPPORTED_CURRENCIES.find((c) => c.code === currency) ?? SUPPORTED_CURRENCIES[0];
  const grouped = (n: number) => Math.abs(Math.round(n)).toLocaleString(curMeta.locale);
  const spaced = (n: number) => `${n < 0 ? "−" : ""}${symbol} ${grouped(n)}`;
  const firstCaption = afterCaption(rulesNow, (setupSettings.dismissedRecurringSuggestions ?? []).includes(SETUP_NO_RECURRING));
  const planned = useMemo(
    () =>
      Array.from(getPlannedByDay(setupSettings.recurringExpenses ?? [], ledger.expenses, currentMonth, currentYear, Math.max(1, ledger.today)).values())
        .flat()
        .sort((a, b) => a.day - b.day),
    [setupSettings.recurringExpenses, ledger.expenses, ledger.today, currentMonth, currentYear],
  );
  // What comes off first: in the month the app started from today, every fixed
  // cost of the month (paid ones count, they are logged on their day); later
  // months, what is still to go.
  const fixedItems: { label: string; amount: number }[] = startCalc
    ? rulesNow
        .map((r) => ({ label: r.remark?.trim() ?? "", amount: mulMoney(r.amount, getRecurringOccurrenceDays(r, currentMonth, currentYear).length) }))
        .filter((i) => i.amount > 0)
    : planned.map((i) => ({ label: i.recurring.remark?.trim() ?? "", amount: i.recurring.amount }));
  const fixedTotal = startCalc ? startCalc.committed : ledger.committedToCome;
  // "₹12,000 EMI and ₹5,000 SIP come off first. The rest is your number."
  const allSetText = (() => {
    if (setupOpen || fixedTotal <= 0) return null;
    const named = fixedItems.length > 0 && fixedItems.length <= 2 && fixedItems.every((i) => !!i.label);
    if (!named) return `${formatCurrency(fixedTotal)} of fixed costs comes off first. The rest is your number.`;
    return `${fixedItems.map((i) => `${formatCurrency(i.amount)} ${i.label}`).join(" and ")} ${fixedItems.length > 1 ? "come" : "comes"} off first. The rest is your number.`;
  })();
  /** No category and nothing to repeat: the quick log would only offer "+ Add your first category". */
  const quickLogEmpty = ledger.ranked.length === 0 && !ledger.repeat;
  const openAdd = () => {
    const el = document.querySelector<HTMLElement>('[data-es-origin="ADD"]');
    if (el) handleAdd(el);
  };
  const handSet = Number(setupSettings.monthlyBudgets?.[monthKeyOf(currentMonth, currentYear)] ?? 0) > 0;
  // The start month's days before sign-up, as the headline counts them
  // (lib/onboarding startMonthCredit, worked out once in useCalculations):
  // only the part of the estimate that nothing logged stands in for is a row
  // of its own; logged spends are in "Already spent".
  const startCredit = startCalc ? ledger.startCredit : null;
  // Still a guess for some of the days before the start, and no answer yet
  // (asked from the 3rd, as first run does): say so under the number, and ask.
  const estimate =
    mounted && startCalc && !startCalc.answered && startCalc.startDay > 2 && startCredit && startCredit.unlogged > 0 ? (
      <StartEstimate
        monthName={monthLong}
        currencyLabel={curMeta.label}
        onAnswer={(spentSoFar) => {
          const patch = planStartMonth(getSettingsSnapshot(), { spentSoFar }, new Date());
          if (Object.keys(patch).length) void updateSetupSettings(patch);
        }}
      />
    ) : null;
  const calc = (
    <NumberCalc
      firstLabel={startCalc ? "Comes in each month" : handSet ? `Set for ${monthLong}` : "Comes in each month"}
      left={spaced(startCalc ? setupSettings.salary : ledger.budget)}
      before={startCredit && startCredit.unlogged > 0 ? spaced(startCredit.unlogged) : undefined}
      beforeLabel={
        startCredit && startCredit.credit > 0
          ? startCalc?.answered
            ? "Not logged before today"
            : "Not logged before today, about"
          : startCalc?.answered
            ? "You said went out before today"
            : undefined
      }
      spent={ledger.spent > 0 ? spaced(ledger.spent) : undefined}
      out={spaced(ledger.committedToCome)}
      daysLeft={ledger.daysCounted}
      perDay={spaced(ledger.perDay)}
      editHref="/settings/budget"
      note={
        startCalc
          ? startCalc.answered
            ? startCredit && startCredit.credit > 0
              ? "Before today is what you said went out since the 1st. What you logged counts towards it."
              : "Before today is what you said went out since the 1st."
            : startCredit && startCredit.credit > 0
            ? startCredit.unlogged > 0
              ? "Before today is a guess for the days you haven't logged. What you logged counts instead."
              : "What you logged before today counts in full; nothing is guessed."
            : rulesNow.length === 0
              ? "Before today is a guess: an even share of your month. Adding EMI, SIP and rent makes it closer."
              : "Before today is a guess: an even share of your month."
          : "Add EMI, SIP and rent still due and this drops to what is really yours."
      }
    />
  );

  /** The number as it stood when the fixed-costs task opened: the "before" of the drop. */
  const perDayBefore = useRef<number | null>(null);
  const onRulesTaskOpen = () => {
    perDayBefore.current = ledgerRef.current.perDay;
  };
  /** Closing the fixed-costs task: the first time it added any, the number drops. */
  const onRulesAdded = () => {
    const l = ledgerRef.current;
    if (!user || readNumberDropped(user.id)) return;
    const snap = getSettingsSnapshot();
    const rules = (snap.recurringExpenses ?? []).filter((r) => r.active);
    const marker = readStartMarker(snap.dismissedRecurringSuggestions);
    const manual = l.expenses.filter((e) => !e.recurringId && !e.deletedAt).length;
    const startMonthNow = l.isCurrentMonth && !!marker && marker.key === monthKeyOf(l.month, l.year) && snap.salary > 0 && manual === 0;
    const whole = (n: number) => formatCurrency(Math.round(n));

    if (startMonthNow && marker) {
      // The same sums as the first number, so the drop is exactly what Today then shows.
      const spentSoFar = readSpentAnswer(snap.dismissedRecurringSuggestions, marker.key);
      const share = startShare({ income: snap.salary, rules, now: marker.date, spentSoFar });
      const before = perDayBefore.current ?? startShare({ income: snap.salary, rules: [], now: marker.date, spentSoFar }).perDay;
      const after = share.perDay;
      if (share.committed <= 0 || before <= after) return;
      markNumberDropped(user.id);
      const rows: DropRow[] = rules
        .flatMap((r) => getRecurringOccurrenceDays(r, l.month, l.year).map((day) => ({ r, day })))
        .sort((a, b) => a.day - b.day)
        .map(({ r, day }, n) => ({
          id: `${r.id}-${n}`,
          label: r.remark?.trim() || l.categoryName(r.category),
          when: `${ordinalDay(day)}${day <= l.today ? ", paid" : ""}`,
          amount: formatCurrency(r.amount),
        }));
      setDrop({
        beforeFigure: grouped(before),
        afterFigure: grouped(after),
        before: formatCurrency(before),
        after: formatCurrency(after),
        rows,
        heading: "YOUR FIXED COSTS THIS MONTH",
        total: whole(share.committed),
        sum: `${whole(snap.salary)} − ${whole(share.committed)} = ${whole(subMoney(snap.salary, share.committed))} for everyday spending. The rest of ${monthLong} gets ${whole(share.free)} of it: ${formatCurrency(after)} a day.`,
      });
      return;
    }

    const d = numberDrop({ remaining: l.remaining, committed: l.committedToCome, daysLeft: l.daysCounted });
    const before = perDayBefore.current ?? d.before;
    if (l.committedToCome <= 0 || before <= d.after) return;
    markNumberDropped(user.id);
    const items: DropRow[] = Array.from(getPlannedByDay(snap.recurringExpenses ?? [], l.expenses, l.month, l.year, Math.max(1, l.today)).values())
      .flat()
      .sort((a, b) => a.day - b.day)
      .map((i, n) => ({ id: `${i.recurring.id}-${n}`, label: i.recurring.remark?.trim() || l.categoryName(i.recurring.category), when: ordinalDay(i.day), amount: formatCurrency(i.recurring.amount) }));
    setDrop({
      beforeFigure: grouped(before),
      afterFigure: grouped(d.after),
      before: formatCurrency(before),
      after: formatCurrency(d.after),
      rows: items,
      heading: "STILL TO GO OUT THIS MONTH",
      total: formatCurrency(l.committedToCome),
      sum: `${formatCurrency(l.remaining)} left − ${formatCurrency(l.committedToCome)} still due = ${formatCurrency(d.free)}. Over ${l.daysCounted} ${l.daysCounted === 1 ? "day" : "days"} that is ${formatCurrency(d.after)} a day.`,
    });
  };

  return (
    <div className="es-home">
      <div className="es-sheet es-today" data-setup={setupSide ? "" : undefined}>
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
            {firstDays ? (
              <span className="es-mono" style={{ fontSize: 11, letterSpacing: "1.5px", color: "var(--ink-3)" }}>
                TODAY · {ledger.today} {monthLong.toUpperCase()} ▾
              </span>
            ) : (
              <>
                <span style={{ fontSize: 17, fontWeight: 650, letterSpacing: "-0.3px" }}>{headline}</span>
                <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
                  {subline} ▾
                </span>
              </>
            )}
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
            <MonthBadge month={currentMonth} year={currentYear} today={ledger.today || 1} daysInMonth={ledger.daysInMonth} size={tier === "tablet" ? 56 : 40} />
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
          waiting ? (
            <div className="es-pad" style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
              <span className="es-display" style={{ fontSize: 34, lineHeight: 1.05, letterSpacing: "-1px" }}>
                Setting up
                <br />
                your month
              </span>
              <p className="es-display" style={{ margin: 0, fontSize: 26, letterSpacing: "-0.6px" }}>
                {waiting.symbol}
                {waiting.perDay} <span style={{ fontSize: 17, color: "var(--ink-3)" }}>a day, before EMI, SIP and rent</span>
              </p>
              <p role="status" style={{ margin: 0, fontSize: 13, color: "var(--ink-3)" }}>
                Your number appears as soon as your account is reached.
              </p>
            </div>
          ) : (
          <div
            className="es-pad"
            style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}
          >
            <span className="es-display" style={{ fontSize: 34, lineHeight: 1.05, letterSpacing: "-1px" }}>
              {FIRST_QUESTION.question}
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
              Set up my number
            </button>
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-3)" }}>
              Once you say, this screen shows what you can spend a day for the rest of the month.
            </p>
          </div>
          )
        ) : firstDays ? (
          <div className="es-pad" style={{ marginTop: 10 }}>
            <FirstDaysHero
              figure={grouped(ledger.perDay)}
              symbol={symbol}
              negative={ledger.perDay < 0}
              today={ledger.today}
              daysInMonth={ledger.daysInMonth}
              daysLeft={ledger.daysCounted}
              caption={firstCaption}
            />
            {estimate}
            <details className="es-first-phone es-first-how">
              <summary>How this is worked out</summary>
              {calc}
            </details>
            <div className="es-first-tablet">
              <button type="button" className="es-btn es-press es-first-log" onClick={openAdd} style={{ width: "100%", margin: "16px 0 0" }}>
                Log a spend
              </button>
              {calc}
            </div>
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
            {estimate}
            {mounted && mode === "day" && ledger.isCurrentMonth && overBy === 0 && ledger.daysCounted > 1 && (
              <p className="es-mono" style={{ margin: "10px 0 0", fontSize: 12, color: "var(--ink-3)" }}>
                Tomorrow, if you stop here: {formatCurrency(Math.max(0, Math.floor(ledger.free / (ledger.daysCounted - 1))))}
              </p>
            )}
            {/* Once per cold launch (a fresh start, a new user, back after a
                while), then gone for the session: it is a hint, not a label. */}
            {mounted && showFlipHint && (
              <p className="es-mono" style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ink-4)" }}>
                {mode === "day" ? "Tap the number for the month" : "Tap the number for today"}
              </p>
            )}
          </div>
        )}

        {mounted && !cardInSide && <FinishSetupCard onRulesAdded={onRulesAdded} onRulesTaskOpen={onRulesTaskOpen} onSession={setSetupSession} openCategoryNonce={openCategoryNonce} />}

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

        {mounted && !needsBudget && !firstDays && ledger.isCurrentMonth && slip?.kind !== "recap" && <YearSlip />}

        {/* The wishlist's monthly question, or a ready wish — only when no other slip is up. */}
        {mounted && !needsBudget && !firstDays && ledger.isCurrentMonth && !slip && <WishSlip formatCurrency={formatCurrency} />}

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

        {!firstDays && (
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
        )}
        </div>

        {/* On an iPad this is the right-hand column: the paper you are
            holding. On a phone the wrapper draws nothing and these simply
            follow the calendar, as they always have. */}
        <div className="es-today-side">
        {firstDays ? (
          <>
            {allSetText && (
              <div className="es-pad">
                <AllSetNote>{allSetText}</AllSetNote>
              </div>
            )}
            {/* No example receipt: the receipt shows once a real spend is
                logged. With the setup card open and no category yet, the
                quick log's "+ Add your first category" moves into the card
                (its "+ New category"), so the card is the one form. */}
            {!(setupOpen && quickLogEmpty) && <p className="es-mono es-first-label">QUICK LOG</p>}
            {!(setupOpen && quickLogEmpty) && <QuickLogRow
              ledger={ledger}
              morphingOrigin={morphingOrigin}
              onPick={handlePickCategory}
              onRepeat={handleRepeat}
              onEmpty={(el) => (setupOpen ? setOpenCategoryNonce((n) => n + 1) : handleAdd(el))}
              formatCurrency={formatCurrency}
            />}
            <button type="button" className="es-btn es-press es-first-log es-first-phone" onClick={openAdd}>
              Log a spend
            </button>
            {mounted && <FinishSetupCard onRulesAdded={onRulesAdded} onRulesTaskOpen={onRulesTaskOpen} onSession={setSetupSession} openCategoryNonce={openCategoryNonce} />}
          </>
        ) : (
          <>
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
                  onEmpty={(el) => (setupOpen ? setOpenCategoryNonce((n) => n + 1) : handleAdd(el))}
                  formatCurrency={formatCurrency}
                />
              </div>
            )}
    
            {mounted && cardInSide && <FinishSetupCard onRulesAdded={onRulesAdded} onRulesTaskOpen={onRulesTaskOpen} onSession={setSetupSession} openCategoryNonce={openCategoryNonce} />}
    
            <ComingUp
              ledger={ledger}
              perDay={needsBudget || !ledger.isCurrentMonth ? null : ledger.perDay}
              onPick={(d) => {
                setSelected(d);
                setSelectNonce((n) => n + 1);
              }}
              formatCurrency={formatCurrency}
            />
          </>
        )}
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

      {drop && (
        <NumberDrops
          symbol={symbol}
          today={ledger.today}
          daysInMonth={ledger.daysInMonth}
          {...drop}
          onLog={() => {
            setDrop(null);
            setTimeout(openAdd, 120);
          }}
          onClose={() => setDrop(null)}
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
      />

    </div>
  );
}
