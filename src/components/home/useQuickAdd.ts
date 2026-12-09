"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCurrency } from "@/hooks/useCurrency";
import { useHomeLedger } from "./useHomeLedger";
import type { FormDraft, FormSeed } from "./MorphExpenseForm";
import { MORPH_CLOSE_MS } from "./MorphExpenseForm";

// The morph's own fold-back time, so this can't drift from its CSS.
const CLOSE_MS = MORPH_CLOSE_MS;
const TOAST_MS = 4000;

/**
 * The plus, on a screen that is not a ledger.
 *
 * The dock carries Add spend on every page, so every page needs somewhere for
 * it to land. Home and Month each own the full machinery — open, edit, delete,
 * repeat, undo — because both are lists of expenses you can act on. You is not:
 * the only thing it needs is the one path from the plus to a saved expense.
 *
 * Sending the user to Home instead was the cheap version of this, and it is
 * the wrong trade: it throws away where they were to do something that did not
 * need them to leave.
 *
 * Deliberately smaller than what the two ledgers run. There is no edit, no
 * delete and no undo here, because nothing on the You page is an expense you
 * can tap.
 */
export function useQuickAdd() {
  const ledger = useHomeLedger();
  const { formatCurrency, symbol } = useCurrency();

  const [seed, setSeed] = useState<FormSeed | null>(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; color: string } | null>(null);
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

  const flash = useCallback((text: string, color: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, color });
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const closeForm = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(false);
    closeTimer.current = setTimeout(() => setSeed(null), CLOSE_MS);
  }, []);

  const handleAdd = useCallback(
    (el: HTMLElement) => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      const now = new Date();
      seedNonce.current += 1;
      setSeed({
        nonce: seedNonce.current,
        origin: "ADD",
        // The same guess Home makes, so the plus opens on the same
        // category wherever it is pressed.
        category: ledger.suggested ?? ledger.categories[0]?.id ?? "",
        amount: "0",
        remark: "",
        // Today, not the month being viewed. The plus logs what you just
        // spent; the ledger you were last looking at says nothing about when.
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        label: "+",
        radius: Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 13,
        onPaper: true,
      });
      setOpen(false);
      // Two frames: one for the panel to mount clipped to the plus, the next
      // to flip it open so the browser animates between them.
      requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    },
    [ledger],
  );

  const handleSave = useCallback(
    async (draft: FormDraft) => {
      const color = ledger.colors[draft.category] ?? "var(--ink)";
      closeForm();
      try {
        await ledger.addExpense({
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
        );
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not save that.", "var(--over)");
      }
    },
    [ledger, closeForm, flash, formatCurrency],
  );

  // While the form is flying out of the plus, the plus itself is the thing
  // being flown — the dock hides it until the panel is open.
  const morphingOrigin = seed && !open ? seed.origin : null;

  return { ledger, symbol, formatCurrency, seed, open, toast, morphingOrigin, handleAdd, closeForm, handleSave };
}
