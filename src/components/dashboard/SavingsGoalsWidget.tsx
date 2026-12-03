"use client";

import { useState, useRef, useCallback, useMemo } from "react";
import { Target, Sparkles, Plus, Check, X } from "lucide-react";
import { m, AnimatePresence } from "framer-motion";
import { useSettings } from "@/hooks/useSettings";
import { useToast } from "@/components/ui/Toast";
import { useCurrency } from "@/hooks/useCurrency";
import { GoalFundingSheet } from "@/components/goals/GoalFundingSheet";
import { applyGoalFunding } from "@/lib/goals";
import { subMoney } from "@/lib/money";
import type { Goal } from "@/types";
import { GOAL_COLORS } from "@/lib/categories";

/**
 * Savings Goals Widget — terrain-styled dashboard card.
 * Shows progress rings, fund/withdraw sheet, and inline progress bars.
 * Returns null when no goals exist.
 */
export function SavingsGoalsWidget() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { toast } = useToast();
  const goals = useMemo(() => settings.goals || [], [settings.goals]);

  const [activeGoal, setActiveGoal] = useState<Goal | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [newColor, setNewColor] = useState(GOAL_COLORS[0]);
  const nameRef = useRef<HTMLInputElement>(null);

  const handleFundSave = (goalId: string, newSaved: number) => {
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;
    const prev = goal.savedAmount;
    const updated = goals.map((g) => (g.id === goalId ? applyGoalFunding(g, newSaved) : g));
    updateSettings({ goals: updated });
    const diff = subMoney(newSaved, prev);
    toast(diff > 0 ? `+${formatCurrency(diff)} added` : `${formatCurrency(-diff)} removed`);
  };

  const handleCreateGoal = useCallback(() => {
    const trimmedName = newName.trim();
    const targetAmt = parseFloat(newTarget);
    if (!trimmedName || !targetAmt || targetAmt <= 0) return;
    const newGoal: Goal = {
      id: `goal-${trimmedName.toLowerCase().replace(/\s+/g, "-")}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmedName,
      targetAmount: targetAmt,
      savedAmount: 0,
      color: newColor,
      deadline: undefined,
      createdAt: Date.now(),
    };
    updateSettings({ goals: [...goals, newGoal] });
    toast(`Goal "${trimmedName}" created`);
    setNewName("");
    setNewTarget("");
    setNewColor(GOAL_COLORS[0]);
    setShowCreate(false);
  }, [newName, newTarget, newColor, goals, updateSettings, toast]);

  const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);
  const totalSaved = goals.reduce((s, g) => s + g.savedAmount, 0);
  const overallPct = totalTarget > 0 ? Math.round((totalSaved / totalTarget) * 100) : 0;

  if (goals.length === 0 && !showCreate) {
    return (
      <m.div
        className="card-terrain overflow-hidden"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flex items-center justify-between p-5">
          <div className="flex items-center gap-2">
            <Target size={16} strokeWidth={1.8} style={{ color: "var(--text-tertiary)" }} aria-hidden="true" />
            <h3 className="text-section-title">
              Savings goals
            </h3>
          </div>
          <button
            onClick={() => { setShowCreate(true); setTimeout(() => nameRef.current?.focus(), 50); }}
            className="chip"
            aria-label="Add savings goal"
          >
            <Plus size={14} aria-hidden="true" /> New goal
          </button>
        </div>
        <AnimatePresence>{showCreate && renderCreateForm()}</AnimatePresence>
      </m.div>
    );
  }

  function renderCreateForm() {
    return (
      <m.div
        key="create-form"
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: "auto", opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden"
      >
        <div className="mx-5 mb-5 flex flex-col gap-2 rounded-ui-lg p-3" style={{ background: "var(--surface-secondary)" }}>
          <input
            ref={nameRef}
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreateGoal(); if (e.key === "Escape") setShowCreate(false); }}
            placeholder="Goal name (e.g. Emergency Fund)"
            maxLength={48}
            className="w-full rounded-lg bg-transparent px-3 py-2 text-sm outline-none"
            style={{ border: "1px solid var(--border)", color: "var(--text-primary)" }}
            aria-label="Goal name"
          />
          <input
            type="number"
            value={newTarget}
            onChange={(e) => setNewTarget(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreateGoal(); }}
            placeholder="Target amount"
            min={1}
            className="w-full rounded-lg bg-transparent px-3 py-2 text-sm outline-none"
            style={{ border: "1px solid var(--border)", color: "var(--text-primary)" }}
            aria-label="Target amount"
          />
          <div className="flex items-center justify-between">
            <div className="flex gap-1.5">
              {GOAL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className="h-5 w-5 rounded-full transition-transform"
                  style={{
                    background: c,
                    transform: newColor === c ? "scale(1.3)" : "scale(1)",
                    outline: newColor === c ? "2px solid var(--accent)" : "none",
                    outlineOffset: "1px",
                  }}
                  aria-label={`Color ${c}`}
                  aria-pressed={newColor === c}
                />
              ))}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => { setShowCreate(false); setNewName(""); setNewTarget(""); }}
                className="flex h-11 w-11 items-center justify-center rounded-lg transition-colors"
                style={{ background: "var(--surface-tertiary)", color: "var(--text-muted)" }}
                aria-label="Cancel"
              >
                <X size={13} />
              </button>
              <button
                type="button"
                onClick={handleCreateGoal}
                disabled={!newName.trim() || !newTarget || parseFloat(newTarget) <= 0}
                className="flex h-11 w-11 items-center justify-center rounded-lg transition-opacity disabled:opacity-40"
                style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                aria-label="Save goal"
              >
                <Check size={13} />
              </button>
            </div>
          </div>
        </div>
      </m.div>
    );
  }

  return (
    <m.div
      className="card-terrain overflow-hidden"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <GoalFundingSheet
        goal={activeGoal}
        onClose={() => setActiveGoal(null)}
        onSave={handleFundSave}
      />

      {/* Header */}
      <div className="flex items-center justify-between p-5 pb-0">
        <div className="flex items-center gap-2">
          <Target size={16} strokeWidth={1.8} style={{ color: "var(--text-tertiary)" }} aria-hidden="true" />
          <h3 className="text-section-title">
            Savings goals
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setShowCreate((v) => !v); setTimeout(() => nameRef.current?.focus(), 50); }}
            className="-my-2 flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)]"
            style={{ color: "var(--text-secondary)" }}
            aria-label="Add savings goal"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Inline new-goal form */}
      <AnimatePresence>{showCreate && renderCreateForm()}</AnimatePresence>

      {/* Overall progress */}
      <div className="mx-5 mt-3">
        <div className="mb-2 flex items-baseline justify-between gap-3 text-xs" style={{ color: "var(--text-muted)" }}>
          <span>
            <span className="text-sm font-semibold font-numeric" style={{ color: "var(--text-primary)" }}>{formatCurrency(totalSaved)}</span>
            {" "}of <span className="font-numeric">{formatCurrency(totalTarget)}</span>
          </span>
          <span className="font-numeric font-medium" style={{ color: "var(--accent)" }}>{overallPct}%</span>
        </div>
        <div className="meter-track h-1.5 w-full" style={{ background: "var(--surface-secondary)" }} role="progressbar" aria-valuenow={Math.min(overallPct, 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Overall savings progress">
          <div
            className="meter-fill rounded-full"
            style={{ "--fill": Math.min(overallPct, 100) / 100, backgroundColor: "var(--accent)" } as React.CSSProperties}
          />
        </div>
      </div>

      {/* Goal list */}
      <div className="mt-2 divide-y px-5 pb-2" style={{ borderColor: "var(--border-subtle)" }}>
        {goals.map((g) => {
          const pct =
            g.targetAmount > 0
              ? Math.round((g.savedAmount / g.targetAmount) * 100)
              : 0;
          const isComplete = pct >= 100;

          return (
            <div key={g.id} className="flex items-center gap-3 py-3" style={{ borderColor: "var(--border-subtle)" }}>
              {/* Progress ring */}
              <svg className="shrink-0" width="40" height="40" viewBox="0 0 40 40" aria-hidden>
                <circle cx="20" cy="20" r="17" fill="none" stroke="var(--surface-secondary)" strokeWidth="3.5" />
                <m.circle
                  cx="20" cy="20" r="17" fill="none"
                  stroke={g.color} strokeWidth="3.5" strokeLinecap="round"
                  initial={{ strokeDasharray: "0 106.8" }}
                  animate={{ strokeDasharray: `${Math.min(pct, 100) * 1.068} 106.8` }}
                  transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                  transform="rotate(-90 20 20)"
                />
                {isComplete ? (
                  <text x="20" y="20" textAnchor="middle" dominantBaseline="central" fontSize="12">✓</text>
                ) : (
                  <text x="20" y="20" textAnchor="middle" dominantBaseline="central" fill={g.color} fontSize="9" fontWeight="700" className="font-numeric">{pct}%</text>
                )}
              </svg>

              {/* Details */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {g.name}
                  </span>
                  {isComplete ? (
                    <span className="shrink-0 flex items-center gap-1 text-xs font-semibold" style={{ color: "var(--accent)" }}>
                      <Sparkles size={12} /> Done
                    </span>
                  ) : (
                    <button
                      onClick={() => {
                        setActiveGoal(g);
                      }}
                      className="-my-1 shrink-0 rounded-ui-full px-3.5 text-[0.8125rem] font-semibold transition-colors min-h-[44px]"
                      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      Fund
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-xs font-numeric" style={{ color: "var(--text-muted)" }}>
                  {formatCurrency(g.savedAmount)} / {formatCurrency(g.targetAmount)}
                  {g.deadline && (
                    <span> · {new Date(g.deadline + "-01").toLocaleDateString(undefined, { month: "short", year: "numeric" })}</span>
                  )}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </m.div>
  );
}
