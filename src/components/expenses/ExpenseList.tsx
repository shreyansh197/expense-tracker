"use client";

import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { m, AnimatePresence } from "framer-motion";
import { Trash2, Edit3, Repeat, Receipt, Check, X, Wallet, Copy } from "lucide-react";
import { useCurrency } from "@/hooks/useCurrency";
import { useSettings } from "@/hooks/useSettings";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { getAllCategories } from "@/lib/categories";
import { useUIStore } from "@/stores/uiStore";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { addMoney } from "@/lib/money";
import { ReceiptIllustration } from "@/components/ui/illustrations";
import { StillWater } from "@/components/ui/illustrations/terrain";
import { filterExpenses, groupByDay, groupByFullDate, groupByCategory } from "@/lib/filters";
import { formatCurrency as fmtCurrency } from "@/lib/utils";
import { fetchRates, convert, getFallbackRates } from "@/lib/exchangeRates";
import { staggerDelay, duration, ease } from "@/lib/motion/tokens";
import type { Expense, CategoryId, CategoryMeta } from "@/types";

/** Drag distance that commits the row to its open (actions revealed) position. */
const SWIPE_THRESHOLD = 56;
/** Width of the revealed action tray: Repeat + Delete, 72px each. */
const REVEAL_WIDTH = 144;
const FULL_DELETE_THRESHOLD = 220;

function useSwipeToDelete(onDelete: () => void) {
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const lockedAxis = useRef<"x" | "y" | null>(null);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (deleting) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    lockedAxis.current = null;
  }, [deleting]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (deleting) return;
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;

    if (!lockedAxis.current) {
      if (Math.abs(dx) > 14 || Math.abs(dy) > 14) {
        lockedAxis.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
      return;
    }

    if (lockedAxis.current === "y") return;

    // Stop propagation to prevent AppShell month-change swipe
    e.stopPropagation();

    // Only allow swipe left — add rubber-band resistance past threshold
    if (dx < 0) {
      const absDx = Math.abs(dx);
      if (absDx > FULL_DELETE_THRESHOLD) {
        // Rubber-band: diminishing returns past full threshold
        const over = absDx - FULL_DELETE_THRESHOLD;
        setOffsetX(-(FULL_DELETE_THRESHOLD + over * 0.3));
      } else {
        setOffsetX(dx);
      }
    }
  }, [deleting]);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (deleting) return;
    if (lockedAxis.current === "x") {
      e.stopPropagation();
    }
    const absOffset = Math.abs(offsetX);

    if (absOffset >= FULL_DELETE_THRESHOLD) {
      // Full swipe — animate off-screen then delete
      setDeleting(true);
      setOffsetX(-9999);
      setTimeout(() => onDelete(), 300);
    } else if (absOffset >= SWIPE_THRESHOLD) {
      // Partial swipe — snap open to reveal the Repeat + Delete actions
      setOffsetX(-REVEAL_WIDTH);
    } else {
      // Below threshold — snap back
      setOffsetX(0);
    }
    touchStartX.current = null;
    touchStartY.current = null;
    lockedAxis.current = null;
  }, [offsetX, onDelete, deleting]);

  const snapBack = useCallback(() => {
    setOffsetX(0);
  }, []);

  const confirmDelete = useCallback(() => {
    setDeleting(true);
    setOffsetX(-9999);
    setTimeout(() => onDelete(), 300);
  }, [onDelete]);

  return { offsetX, deleting, onTouchStart, onTouchMove, onTouchEnd, snapBack, confirmDelete };
}

interface ExpenseListProps {
  expenses: Expense[];
  onDelete: (id: string) => void | Promise<void>;
  onDeleteMany?: (ids: string[]) => void | Promise<void>;
  activeCategories: CategoryId[];
  searchQuery: string;
  amountMin?: number;
  amountMax?: number;
  dayMin?: number;
  dayMax?: number;
  sortBy?: string;
  /** When true, groups by full date and shows absolute date labels */
  crossMonth?: boolean;
  /** "day" groups by day (default), "category" groups by category */
  viewMode?: "day" | "category";
}

interface DayGroup {
  day: number;
  month?: number;
  year?: number;
  total: number;
  expenses: Expense[];
}

const PAGE_SIZE = 20;

export function ExpenseList({
  expenses,
  onDelete,
  onDeleteMany,
  activeCategories,
  searchQuery,
  amountMin,
  amountMax,
  dayMin,
  dayMax,
  sortBy = "day-desc",
  crossMonth = false,
  viewMode = "day",
}: ExpenseListProps) {
  const openEditForm = useUIStore((s) => s.openEditForm);
  const openAddForm = useUIStore((s) => s.openAddForm);
  const { currentMonth, currentYear } = useUIStore();
  const { formatCurrency } = useCurrency();
  const { settings } = useSettings();
  const baseCurrency = settings.currency || "INR";
  const multiCurrency = settings.multiCurrencyEnabled ?? false;

  // Pre-fetch exchange rates when multi-currency is on
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!multiCurrency) return;
    let cancelled = false;
    fetchRates(baseCurrency).then((r) => {
      if (!cancelled) setRates(r);
    });
    return () => { cancelled = true; };
  }, [multiCurrency, baseCurrency]);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Selection is a mode, not permanent chrome: rows show their category until asked.
  const [selectMode, setSelectMode] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [pendingDeletes, setPendingDeletes] = useState<Set<string>>(new Set());
  const pendingTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // One-time swipe-to-delete hint on first expense
  const [swipeHintShown, setSwipeHintShown] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("expenstream-swipe-hint") === "1";
  });
  useEffect(() => {
    if (swipeHintShown) return;
    const timer = setTimeout(() => {
      localStorage.setItem("expenstream-swipe-hint", "1");
      setSwipeHintShown(true);
    }, 2500); // animation plays for ~1.5s, then mark as shown
    return () => clearTimeout(timer);
  }, [swipeHintShown]);

  const handleDelete = async (id: string) => {
    const expense = expenses.find(e => e.id === id);
    // Optimistically hide the expense and show undo toast
    setPendingDeletes((prev) => new Set(prev).add(id));
    const timer = setTimeout(async () => {
      try {
        await onDelete(id);
      } catch {
        toast("Couldn't delete the expense. Please try again.", "error");
      } finally {
        // Keep it hidden until the delete has committed, otherwise it flashes back.
        setPendingDeletes((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        pendingTimers.current.delete(id);
      }
    }, 10000);
    pendingTimers.current.set(id, timer);
    const msg = expense ? `${formatCurrency(expense.amount)} deleted` : "Expense deleted";
    toast(msg, "error", {
      label: "Undo",
      onClick: () => {
        clearTimeout(pendingTimers.current.get(id));
        pendingTimers.current.delete(id);
        setPendingDeletes((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      },
    });
  };

  const filtered = useMemo(
    () => filterExpenses(expenses, { activeCategories, searchQuery, amountMin, amountMax, dayMin, dayMax }).filter((e) => !pendingDeletes.has(e.id)),
    [expenses, activeCategories, searchQuery, amountMin, amountMax, dayMin, dayMax, pendingDeletes]
  );

  const filterKey = useMemo(
    () => [activeCategories.join(","), searchQuery, amountMin, amountMax, dayMin, dayMax, sortBy].join("|"),
    [activeCategories, searchQuery, amountMin, amountMax, dayMin, dayMax, sortBy]
  );

  // Helper: convert an expense amount to base currency if needed
  const toBase = useCallback((e: Expense): number => {
    if (!multiCurrency || !baseCurrency || !e.currency || e.currency === baseCurrency) return e.amount;
    const effectiveRates = rates ?? getFallbackRates(baseCurrency);
    return convert(e.amount, e.currency, baseCurrency, effectiveRates);
  }, [multiCurrency, baseCurrency, rates]);

  // Category metadata map for groupByCategory enrichment
  const categoryMetaMap = useMemo(() => {
    const allCats = getAllCategories(settings.customCategories, settings.hiddenDefaults);
    const map = new Map();
    for (const c of allCats) map.set(c.id, c);
    return map;
  }, [settings.customCategories, settings.hiddenDefaults]);

  const grouped = useMemo(
    () => crossMonth ? groupByFullDate(filtered, sortBy) : groupByDay(filtered, sortBy),
    [filtered, sortBy, crossMonth]
  );

  const groupedByCategory = useMemo(
    () => viewMode === "category" ? groupByCategory(filtered, sortBy, categoryMetaMap) : [],
    [filtered, sortBy, viewMode, categoryMetaMap]
  );

  // Category median map for the ↑ ambient signal
  const categoryMedians = useMemo(() => {
    const byCategory: Record<string, number[]> = {};
    for (const e of filtered) {
      if (!byCategory[e.category]) byCategory[e.category] = [];
      byCategory[e.category].push(e.amount);
    }
    const result: Record<string, number> = {};
    for (const [cat, amounts] of Object.entries(byCategory)) {
      const sorted = [...amounts].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      result[cat] = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    }
    return result;
  }, [filtered]);

  // Flatten for pagination count
  const totalCount = useMemo(() => {
    let c = 0;
    for (const g of grouped) c += g.expenses.length;
    return c;
  }, [grouped]);

  const hasMore = visibleCount < totalCount;

  // Paginated groups
  const paginatedGroups = useMemo(() => {
    let count = 0;
    const result: DayGroup[] = [];
    for (const g of grouped) {
      if (count >= visibleCount) break;
      const remaining = visibleCount - count;
      if (g.expenses.length <= remaining) {
        result.push(g);
        count += g.expenses.length;
      } else {
        result.push({
          day: g.day,
          expenses: g.expenses.slice(0, remaining),
          total: g.expenses.slice(0, remaining).reduce((s, e) => addMoney(s, e.amount), 0),
        });
        count += remaining;
      }
    }
    return result;
  }, [grouped, visibleCount]);

  // Selection helpers
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectDay = useCallback(
    (dayExpenses: Expense[]) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        const allSelected = dayExpenses.every((e) => next.has(e.id));
        if (allSelected) {
          dayExpenses.forEach((e) => next.delete(e.id));
        } else {
          dayExpenses.forEach((e) => next.add(e.id));
        }
        return next;
      });
    },
    []
  );

  const handleBulkDelete = async () => {
    const count = selectedIds.size;
    const ok = await confirm({
      title: `Delete ${count} expense${count !== 1 ? "s" : ""}`,
      message: `Are you sure you want to delete ${count} selected expense${count !== 1 ? "s" : ""}? This cannot be undone.`,
      confirmLabel: "Delete All",
      variant: "danger",
    });
    if (ok) {
      const ids = [...selectedIds];
      try {
        if (onDeleteMany) {
          await onDeleteMany(ids);
        } else {
          for (const id of ids) {
            await onDelete(id);
          }
        }
      } catch {
        toast("Couldn't delete the selected expenses. Please try again.", "error");
        return;
      }
      setSelectedIds(new Set());
      toast(`${count} expense${count !== 1 ? "s" : ""} deleted`, "error");
    }
  };

  const listRef = useRef<HTMLDivElement>(null);
  const selecting = selectMode || selectedIds.size > 0;

  const exitSelection = () => {
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  /** "Today" / "Yesterday" / weekday for the last week, then the date. */
  const dayLabel = (group: DayGroup): { primary: string; secondary?: string } => {
    const groupMonth = group.month ?? currentMonth;
    const groupYear = group.year ?? currentYear;
    const d = new Date(groupYear, groupMonth - 1, group.day);
    // Cross-month mode: always show full date e.g. "Mar 15, 2024"
    if (crossMonth) {
      const isThisYear = groupYear === new Date().getFullYear();
      return { primary: d.toLocaleString("en", { month: "short", day: "numeric", year: isThisYear ? undefined : "numeric" }) };
    }
    const date = d.toLocaleString("en", { day: "numeric", month: "short" });
    const today = new Date();
    const todayDay = today.getDate(), todayMonth = today.getMonth() + 1, todayYear = today.getFullYear();
    if (group.day === todayDay && groupMonth === todayMonth && groupYear === todayYear) return { primary: "Today", secondary: date };
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    if (group.day === yesterday.getDate() && groupMonth === yesterday.getMonth() + 1 && groupYear === yesterday.getFullYear()) return { primary: "Yesterday", secondary: date };
    const diffDays = Math.round((today.getTime() - d.getTime()) / 86400000);
    if (diffDays > 0 && diffDays <= 6) return { primary: d.toLocaleString("en", { weekday: "long" }), secondary: date };
    return { primary: date, secondary: d.toLocaleString("en", { weekday: "short" }) };
  };

  if (filtered.length === 0) {
    const hasFilters = !!(searchQuery || activeCategories.length > 0);
    return (
      <EmptyState
        icon={hasFilters ? Receipt : Wallet}
        illustration={hasFilters ? <ReceiptIllustration /> : <StillWater />}
        title={hasFilters ? "No results found" : "No expenses yet"}
        description={
          hasFilters
            ? searchQuery
              ? `No results for "${searchQuery}". Try a different search or adjust filters.`
              : "Try adjusting your filters or search terms."
            : "Your spending history will appear here — filterable by category, date, and amount. Add your first expense to get started."
        }
        action={!hasFilters ? { label: "Add Expense", onClick: openAddForm } : undefined}
      />
    );
  }

  return (
    <div ref={listRef} className="space-y-5" aria-live="polite">
      {/* Screen reader expense count announcement */}
      <p className="sr-only">{filtered.length} expense{filtered.length !== 1 ? "s" : ""} shown</p>

      {/* List toolbar — count at rest, batch actions while selecting */}
      <div
        className={`-mb-3 flex min-h-11 items-center justify-between gap-3 px-1 ${selecting ? "sticky top-0 z-10" : ""}`}
        style={selecting ? { background: "var(--page-bg)" } : undefined}
      >
        <span className="text-[0.8125rem]" style={{ color: selecting ? "var(--text-primary)" : "var(--text-muted)", fontWeight: selecting ? 600 : 400 }}>
          {selecting
            ? `${selectedIds.size} selected`
            : `${filtered.length} expense${filtered.length !== 1 ? "s" : ""}`}
        </span>
        {selecting ? (
          <div className="flex items-center gap-1">
            <button
              onClick={handleBulkDelete}
              disabled={selectedIds.size === 0}
              className="btn-danger btn-sm"
            >
              <Trash2 size={13} aria-hidden="true" />
              Delete
            </button>
            <button
              onClick={exitSelection}
              className="-mr-2 flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)]"
              style={{ color: "var(--text-secondary)" }}
              aria-label="Clear selection"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setSelectMode(true)}
            className="-mr-2 flex min-h-11 items-center rounded-ui-full px-3 text-[0.8125rem] font-medium transition-colors hover:bg-[var(--surface-secondary)]"
            style={{ color: "var(--accent)" }}
          >
            Select
          </button>
        )}
      </div>

      {/* Category view mode */}
      {viewMode === "category" ? (
        <>
          {groupedByCategory.map((catGroup) => (
            <section key={`${filterKey}-cat-${catGroup.category}`}>
              {/* Category header */}
              <div
                className="sticky top-0 z-[5] flex min-h-10 items-center justify-between gap-3 px-1 py-1.5"
                style={{ background: "var(--page-bg)" }}
              >
                <div className="flex min-w-0 items-baseline gap-2">
                  <span
                    className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full"
                    style={{ background: catGroup.color }}
                    aria-hidden="true"
                  />
                  <h3 className="truncate text-[0.9375rem] font-semibold" style={{ color: "var(--text-primary)" }}>
                    {catGroup.label}
                  </h3>
                  <span className="shrink-0 text-xs" style={{ color: "var(--text-muted)" }}>
                    {catGroup.expenses.length} item{catGroup.expenses.length !== 1 ? "s" : ""}
                  </span>
                </div>
                <span
                  className="shrink-0 font-numeric text-[0.8125rem] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {formatCurrency(catGroup.total)}
                </span>
              </div>
              {/* Expenses in this category */}
              <div className="list-group">
                <AnimatePresence initial={false}>
                  {catGroup.expenses.map((expense, idx) => (
                    <SwipeableExpenseItem
                      key={expense.id}
                      expense={expense}
                      idx={idx}
                      meta={categoryMetaMap.get(expense.category)}
                      subtitle="date"
                      selecting={selecting}
                      selectedIds={selectedIds}
                      formatCurrency={formatCurrency}
                      toggleSelect={toggleSelect}
                      openEditForm={openEditForm}
                      handleDelete={handleDelete}
                      baseCurrency={baseCurrency}
                      multiCurrency={multiCurrency}
                      rates={rates}
                      swipeHint={false}
                      categoryMedian={categoryMedians[expense.category]}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </section>
          ))}
        </>
      ) : (
        <>

      {paginatedGroups.map((group, gIdx) => {
        const label = dayLabel(group);
        const allSelected = group.expenses.every((e) => selectedIds.has(e.id));
        return (
        <section key={`${filterKey}-${group.day}`}>
          {/* Day header — opaque in the page colour so rows pass cleanly beneath it */}
          <div
            className="sticky top-0 z-[5] flex min-h-10 items-center justify-between gap-3 px-1 py-1.5"
            style={{ background: "var(--page-bg)" }}
          >
            <div className="flex min-w-0 items-center gap-1">
              {selecting && (
                <button
                  onClick={() => toggleSelectDay(group.expenses)}
                  className="-my-1 -ml-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-ui-full"
                  role="checkbox"
                  aria-checked={allSelected}
                  aria-label={`Select all day ${group.day}`}
                >
                  <SelectMark checked={allSelected} />
                </button>
              )}
              <div className="flex min-w-0 items-baseline gap-2">
                <h3 className="truncate text-[0.9375rem] font-semibold" style={{ color: "var(--text-primary)" }}>
                  {label.primary}
                </h3>
                {label.secondary && (
                  <span className="shrink-0 text-xs" style={{ color: "var(--text-muted)" }}>{label.secondary}</span>
                )}
              </div>
            </div>
            <span
              className="shrink-0 font-numeric text-[0.8125rem] font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              {formatCurrency(group.expenses.reduce((s, e) => s + toBase(e), 0))}
            </span>
          </div>

          {/* Expense items */}
          <div className="list-group">
            <AnimatePresence initial={false}>
            {group.expenses.map((expense, idx) => (
              <SwipeableExpenseItem
                key={expense.id}
                expense={expense}
                idx={idx}
                meta={categoryMetaMap.get(expense.category)}
                subtitle="category"
                selecting={selecting}
                selectedIds={selectedIds}
                formatCurrency={formatCurrency}
                toggleSelect={toggleSelect}
                openEditForm={openEditForm}
                handleDelete={handleDelete}
                baseCurrency={baseCurrency}
                multiCurrency={multiCurrency}
                rates={rates}
                swipeHint={!swipeHintShown && gIdx === 0 && idx === 0}
                categoryMedian={categoryMedians[expense.category]}
              />
            ))}
            </AnimatePresence>
          </div>
        </section>
        );
      })}

        </>
      )}

      {/* Infinite scroll sentinel — only in day mode */}
      {viewMode !== "category" && hasMore && (
        <InfiniteScrollSentinel onIntersect={() => setVisibleCount((v) => v + PAGE_SIZE)} />
      )}
    </div>
  );
}

/** Round selection mark shared by rows and day headers. */
function SelectMark({ checked }: { checked: boolean }) {
  return (
    <span
      className="flex h-[22px] w-[22px] items-center justify-center rounded-full transition-colors"
      style={{
        background: checked ? "var(--accent)" : "transparent",
        border: checked ? "1.5px solid var(--accent)" : "1.5px solid var(--border-strong)",
        color: "var(--on-accent)",
      }}
      aria-hidden="true"
    >
      {checked && <Check size={13} strokeWidth={3} />}
    </span>
  );
}

function InfiniteScrollSentinel({ onIntersect }: { onIntersect: () => void }) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onIntersectRef = useRef(onIntersect);
  useEffect(() => { onIntersectRef.current = onIntersect; });

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onIntersectRef.current();
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={sentinelRef} className="flex justify-center py-4">
      <span className="text-xs" style={{ color: "var(--text-muted)" }}>Loading more…</span>
    </div>
  );
}

function SwipeableExpenseItem({
  expense,
  idx,
  meta,
  subtitle,
  selecting,
  selectedIds,
  formatCurrency,
  toggleSelect,
  openEditForm,
  handleDelete,
  baseCurrency,
  multiCurrency,
  rates,
  swipeHint = false,
  categoryMedian,
}: {
  expense: Expense;
  idx: number;
  /** Category metadata (includes custom categories). */
  meta?: CategoryMeta;
  /** What the second line carries: the category (day view) or the date (category view). */
  subtitle: "category" | "date";
  /** True while the list is in selection mode — the icon becomes a checkbox. */
  selecting: boolean;
  selectedIds: Set<string>;
  formatCurrency: (n: number) => string;
  toggleSelect: (id: string) => void;
  openEditForm: (id: string) => void;
  handleDelete: (id: string) => void;
  baseCurrency: string;
  multiCurrency: boolean;
  rates: Record<string, number> | null;
  swipeHint?: boolean;
  categoryMedian?: number;
}) {
  const deleteCallback = useCallback(() => { handleDelete(expense.id); }, [handleDelete, expense.id]);
  const { offsetX, deleting, onTouchStart, onTouchMove, onTouchEnd, snapBack, confirmDelete } = useSwipeToDelete(deleteCallback);

  const isSelected = selectedIds.has(expense.id);
  const absOffset = Math.abs(offsetX);
  const isRevealing = absOffset > 10;
  const isHighSpend = categoryMedian !== undefined && categoryMedian > 0 && expense.amount > categoryMedian * 2;
  const isFullSwipe = absOffset >= FULL_DELETE_THRESHOLD;
  const isDragging = absOffset > 0 && absOffset < 9000;

  const categoryLabel = meta?.label ?? expense.category;
  const title = expense.remark?.trim() || categoryLabel;
  const dateLabel = new Date(expense.year, expense.month - 1, expense.day).toLocaleString("en", { day: "numeric", month: "short" });
  // Second line: never repeat the title, so an expense with no remark stays one line.
  const secondary = subtitle === "date" ? dateLabel : expense.remark?.trim() ? categoryLabel : "";

  const duplicate = () => {
    snapBack();
    useUIStore.getState().openAddForm({
      amount: expense.amount,
      category: expense.category,
      remark: expense.remark,
    });
  };

  return (
    <m.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={deleting ? { opacity: 0, height: 0 } : { opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -80, height: 0 }}
      transition={deleting
        ? { duration: duration.normal, ease: ease.out }
        : { delay: staggerDelay(idx), duration: duration.normal, ease: ease.out }
      }
      className="relative overflow-hidden"
    >

      {/* Action tray — sits behind the row, revealed as the row slides left */}
      {(absOffset > 0 || swipeHint) && (
        <div
          className="absolute inset-0 flex items-stretch justify-end"
          style={{
            background: isFullSwipe ? "var(--danger)" : "var(--surface-secondary)",
            transition: isDragging ? "none" : "background 0.2s",
          }}
          aria-hidden
        >
          {!isFullSwipe && (
            <button
              onClick={duplicate}
              className="flex w-[72px] flex-col items-center justify-center gap-1 text-[11px] font-medium"
              style={{ color: "var(--text-secondary)" }}
              tabIndex={-1}
            >
              <Copy size={18} strokeWidth={1.8} />
              Repeat
            </button>
          )}
          <button
            onClick={confirmDelete}
            className="flex w-[72px] flex-col items-center justify-center gap-1 text-[11px] font-semibold"
            style={{ background: "var(--danger)", color: "var(--on-accent)" }}
            tabIndex={-1}
          >
            <Trash2 size={18} strokeWidth={1.9} />
            Delete
          </button>
        </div>
      )}

      {/* Foreground row */}
      <div
        tabIndex={0}
        aria-description="Swipe left for Repeat and Delete, or press Delete to remove"
        onKeyDown={(e) => {
          if (e.key === "Enter") openEditForm(expense.id);
          if (e.key === "Delete" || e.key === "Backspace") handleDelete(expense.id);
          if (e.key === " ") { e.preventDefault(); toggleSelect(expense.id); }
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onClick={() => {
          if (absOffset === REVEAL_WIDTH) { snapBack(); return; }
          if (absOffset !== 0) return;
          if (selecting) toggleSelect(expense.id);
          else openEditForm(expense.id);
        }}
        className="group relative flex min-h-[60px] cursor-pointer items-center gap-3 px-4 py-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40"
        style={{
          background: isSelected
            ? "color-mix(in srgb, var(--accent) 9%, var(--surface))"
            : "var(--surface)",
          transform: `translateX(${offsetX > -9000 ? offsetX : -window.innerWidth}px)`,
          transition: isDragging ? "none" : "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.15s",
          willChange: isRevealing ? "transform" : undefined,
          animation: swipeHint && absOffset === 0 ? "swipe-hint 1.5s cubic-bezier(0.22, 1, 0.36, 1) 0.8s" : undefined,
        }}
      >
        {selecting ? (
          <button
            onClick={(e) => { e.stopPropagation(); toggleSelect(expense.id); }}
            className="-mx-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-ui-full"
            role="checkbox"
            aria-checked={isSelected}
            aria-label="Select expense"
          >
            <SelectMark checked={isSelected} />
          </button>
        ) : (
          <CategoryIcon icon={meta?.icon} color={meta?.color} />
        )}

        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-medium leading-snug" style={{ color: "var(--text-primary)" }} title={expense.remark || undefined}>
            {title}
          </p>
          {(secondary || expense.isRecurring) && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
              {secondary && <span className="truncate">{secondary}</span>}
              {expense.isRecurring && (
                <span className="flex shrink-0 items-center gap-1" aria-label="Recurring">
                  {secondary && <span aria-hidden="true">·</span>}
                  <Repeat size={11} aria-hidden="true" />
                  <span>Recurring</span>
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-center gap-1">
            {isHighSpend && (
              <span className="text-xs font-semibold leading-none" style={{ color: "var(--warning-text)" }} aria-label="Above usual" title="Above usual for this category">↑</span>
            )}
            <span className="text-amount text-[0.9375rem] font-semibold font-numeric" style={{ color: "var(--text-primary)" }}>
              {multiCurrency && expense.currency && expense.currency !== baseCurrency
                ? fmtCurrency(expense.amount, expense.currency)
                : formatCurrency(expense.amount)}
            </span>
          </div>
          {multiCurrency && expense.currency && expense.currency !== baseCurrency && (
            <span className="text-xs text-amount font-numeric" style={{ color: "var(--text-muted)" }}>
              ≈ {fmtCurrency(convert(expense.amount, expense.currency, baseCurrency, rates ?? getFallbackRates(baseCurrency)), baseCurrency)}
            </span>
          )}
        </div>

        {/* Row actions. From sm up they appear on hover/focus. On phones touch uses the
            swipe tray, so these stay in the accessibility tree (visually hidden until
            focused) — otherwise screen-reader users would have no Repeat or Delete. */}
        <div className="-mr-2 flex items-center transition-opacity max-sm:sr-only max-sm:focus-within:not-sr-only sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button
            onClick={(e) => { e.stopPropagation(); duplicate(); }}
            className="flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
            style={{ color: "var(--text-tertiary)" }}
            aria-label="Duplicate expense"
          >
            <Copy size={16} aria-hidden="true" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); openEditForm(expense.id); }}
            className="flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
            style={{ color: "var(--text-tertiary)" }}
            aria-label="Edit expense"
          >
            <Edit3 size={16} aria-hidden="true" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleDelete(expense.id); }}
            className="flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-err-soft hover:text-err-text"
            style={{ color: "var(--text-tertiary)" }}
            aria-label="Delete expense"
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </m.div>
  );
}
