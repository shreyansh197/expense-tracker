"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { m, AnimatePresence } from "framer-motion";
import { Zap, Plus, X, Check, Pin, LayoutList, Tag } from "lucide-react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useUIStore } from "@/stores/uiStore";
import { useToast } from "@/components/ui/Toast";
import { getAllCategories } from "@/lib/categories";
import type { ExpenseTemplate } from "@/types";

interface QuickTemplatesProps {
  viewMode: "day" | "category";
  onViewModeChange: (mode: "day" | "category") => void;
}

/**
 * QuickTemplates — scrollable pinned-expense chip row with a fixed view-mode
 * toggle anchored to the right edge.
 *
 * Layout:
 *   [ ⚡chip … ⚡chip  + ]  (scrolls)   |  [⊞][⊟]  (fixed)
 *
 * The "+" lives inside the scroll container so it travels with the chips.
 * After saving a new template the row auto-scrolls to reveal it.
 */
export function QuickTemplates({ viewMode, onViewModeChange }: QuickTemplatesProps) {
  const { settings, updateSettings } = useSettings();
  const { symbol, formatCurrency } = useCurrency();
  const { openAddForm } = useUIStore();
  const { toast } = useToast();

  const templates: ExpenseTemplate[] = settings.quickTemplates ?? [];
  const allCategories = getAllCategories(settings.customCategories, settings.hiddenDefaults);

  const [showCreate, setShowCreate] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newCategory, setNewCategory] = useState(allCategories[0]?.id ?? "food");

  // Ref for the scroll container so we can scroll-to-end after adding a chip
  const scrollRef = useRef<HTMLDivElement>(null);

  // Stop AppShell month-swipe from triggering when the user scrolls this row
  const swipeStartX = useRef<number | null>(null);

  // Sentinel pattern: a real + button lives inside the scroll area and travels with chips.
  // An IntersectionObserver fires when it scrolls out of view → we show a fixed + next to
  // the toggle. When templates shrink and it comes back into view, the fixed + disappears.
  const plusSentinelRef = useRef<HTMLButtonElement>(null);
  const [plusFixed, setPlusFixed] = useState(false);

  useEffect(() => {
    const sentinel = plusSentinelRef.current;
    const scroll = scrollRef.current;
    if (!sentinel || !scroll) {
      setPlusFixed(false);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setPlusFixed(!entry.isIntersecting),
      { root: scroll, threshold: 0 },
    );
    io.observe(sentinel);
    return () => io.disconnect();
    // re-run when sentinel mounts/unmounts (template count or form toggled)
  }, [templates.length, showCreate]);
  const onChipRowTouchStart = useCallback((e: React.TouchEvent) => {
    swipeStartX.current = e.touches[0].clientX;
  }, []);
  const onChipRowTouchEnd = useCallback((e: React.TouchEvent) => {
    if (swipeStartX.current === null) return;
    const dx = Math.abs(e.changedTouches[0].clientX - swipeStartX.current);
    swipeStartX.current = null;
    if (dx > 10) e.stopPropagation();
  }, []);

  const handleAddExpense = (t: ExpenseTemplate) => {
    openAddForm({ amount: t.amount, category: t.category, remark: t.remark ?? t.label });
    toast(`${t.label} — ready to log`, "success");
  };

  const handleRemove = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    updateSettings({ quickTemplates: templates.filter((t) => t.id !== id) });
  };

  const handleCreate = () => {
    const amt = parseFloat(newAmount);
    if (!newLabel.trim() || isNaN(amt) || amt <= 0) return;
    const template: ExpenseTemplate = {
      id: `tpl-${Date.now()}`,
      label: newLabel.trim(),
      amount: amt,
      category: newCategory,
    };
    updateSettings({ quickTemplates: [...templates, template] });
    setNewLabel("");
    setNewAmount("");
    setShowCreate(false);
    toast(`"${template.label}" template saved`);
    // Scroll to reveal the newly added chip
    setTimeout(() => {
      scrollRef.current?.scrollTo({ left: scrollRef.current.scrollWidth, behavior: "smooth" });
    }, 80);
  };

  /* ── View-mode toggle ── */
  const ViewToggle = (
    <div
      className="flex shrink-0 items-center gap-0.5 rounded-ui-full p-[3px]"
      style={{ background: "var(--surface-secondary)" }}
      role="group"
      aria-label="Group expenses by"
    >
      <button
        onClick={() => { onViewModeChange("day"); localStorage.setItem("expenstream-expenses-view", "day"); }}
        aria-pressed={viewMode === "day"}
        aria-label="Group by day"
        title="Group by day"
        className="flex h-[30px] w-9 items-center justify-center rounded-ui-full transition-colors"
        style={{
          background: viewMode === "day" ? "var(--accent)" : "transparent",
          color: viewMode === "day" ? "var(--on-accent)" : "var(--text-tertiary)",
        }}
      >
        <LayoutList size={15} aria-hidden="true" />
      </button>
      <button
        onClick={() => { onViewModeChange("category"); localStorage.setItem("expenstream-expenses-view", "category"); }}
        aria-pressed={viewMode === "category"}
        aria-label="Group by category"
        title="Group by category"
        className="flex h-[30px] w-9 items-center justify-center rounded-ui-full transition-colors"
        style={{
          background: viewMode === "category" ? "var(--accent)" : "transparent",
          color: viewMode === "category" ? "var(--on-accent)" : "var(--text-tertiary)",
        }}
      >
        <Tag size={15} aria-hidden="true" />
      </button>
    </div>
  );

  const addChipClass = "chip w-9 justify-center px-0";

  return (
    <div className="space-y-2">
      {/* ── Main chip row ── */}
      <div className="flex items-center gap-2">
        {/* Scrollable area — flex-1 so the toggle stays pinned to the right */}
        <div
          ref={scrollRef}
          className="flex-1 min-w-0 overflow-x-auto scrollbar-hide"
          onTouchStart={onChipRowTouchStart}
          onTouchEnd={onChipRowTouchEnd}
        >
          {/* Inner row uses max-content so chips don't wrap */}
          <div className="flex items-center gap-2" style={{ width: "max-content", minWidth: "100%" }}>

            {/* Empty-state CTA (disappears once first template is created) */}
            {templates.length === 0 && !showCreate && (
              <button
                onClick={() => setShowCreate(true)}
                className="chip"
                style={{ borderStyle: "dashed" }}
                aria-label="Add quick template"
              >
                <Pin size={13} aria-hidden="true" />
                Pin quick expense
              </button>
            )}

            {/* Template chips — the chip is a group so the remove control is a sibling, not a nested button */}
            {templates.map((t) => {
              const cat = allCategories.find((c) => c.id === t.category);
              return (
                <m.div
                  key={t.id}
                  className="chip gap-0 p-0"
                  whileTap={{ scale: 0.97 }}
                >
                  <button
                    onClick={() => handleAddExpense(t)}
                    className="flex h-full min-h-[2.25rem] items-center gap-1.5 rounded-l-full pl-3 pr-1.5"
                    aria-label={`Quick add ${t.label} for ${formatCurrency(t.amount)}`}
                  >
                    <Zap
                      size={13}
                      className="shrink-0"
                      style={{ color: `color-mix(in srgb, ${cat?.color ?? "var(--accent)"} 80%, var(--text-primary))` }}
                      aria-hidden="true"
                    />
                    <span className="max-w-[96px] truncate">{t.label}</span>
                    <span className="font-numeric font-semibold" style={{ color: "var(--text-primary)" }}>{formatCurrency(t.amount)}</span>
                  </button>
                  <button
                    onClick={(e) => handleRemove(t.id, e)}
                    className="flex h-full min-h-[2.25rem] w-8 items-center justify-center rounded-r-full transition-colors hover:text-[var(--text-primary)]"
                    style={{ color: "var(--text-tertiary)" }}
                    aria-label={`Remove ${t.label} template`}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </m.div>
              );
            })}

            {/* Sentinel + button — scrolls with chips; when it leaves view the fixed + activates */}
            {!showCreate && templates.length > 0 && (
              <button
                ref={plusSentinelRef}
                onClick={() => setShowCreate(true)}
                className={addChipClass}
                style={{ borderStyle: "dashed" }}
                aria-label="Add quick template"
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            )}

          </div>
        </div>

        {/* Fixed + button — only appears when the sentinel has scrolled out of view */}
        {!showCreate && templates.length > 0 && plusFixed && (
          <button
            onClick={() => setShowCreate(true)}
            className={addChipClass}
            style={{ borderStyle: "dashed" }}
            aria-label="Add quick template"
          >
            <Plus size={15} aria-hidden="true" />
          </button>
        )}

        {/* View-mode toggle — anchored to the right, never scrolls */}
        {ViewToggle}
      </div>

      {/* ── Inline create form (expands below the chip row) ── */}
      <AnimatePresence>
        {showCreate && (
          <m.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div
              className="card flex flex-col gap-2 p-3"
            >
              {/* Row 1: Label */}
              <input
                type="text"
                placeholder="Label (e.g. Coffee)"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                maxLength={20}
                autoFocus
                className="form-input"
                aria-label="Template label"
              />
              {/* Row 2: Amount + Category + Actions */}
              <div className="flex items-center gap-2">
                <div className="relative shrink-0">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: "var(--text-muted)" }}>{symbol}</span>
                  <input
                    type="number"
                    placeholder="0"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    className="form-input w-24 font-numeric"
                    style={{ paddingLeft: "1.75rem" }}
                    aria-label="Template amount"
                    min="0.01"
                    step="0.01"
                  />
                </div>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="form-select min-w-0 flex-1"
                  aria-label="Template category"
                >
                  {allCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={handleCreate}
                    disabled={!newLabel.trim() || !newAmount}
                    className="flex h-11 w-11 items-center justify-center rounded-ui-md disabled:opacity-40"
                    style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                    aria-label="Save template"
                  >
                    <Check size={17} aria-hidden="true" />
                  </button>
                  <button
                    onClick={() => setShowCreate(false)}
                    className="flex h-11 w-11 items-center justify-center rounded-ui-md"
                    style={{ background: "var(--surface-secondary)", color: "var(--text-secondary)" }}
                    aria-label="Cancel"
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

