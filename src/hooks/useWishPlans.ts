"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useExpenses, deleteExpenseRecord } from "@/hooks/useExpenses";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import { getAllCategories } from "@/lib/categories";
import { generateUUID } from "@/lib/syncEngine";
import { planPayment, planState, savedFor, tendPlan, wishCategory, type PlanChoice, type PlanState } from "@/lib/wishlist";
import type { WishItem } from "@/types";

/**
 * Saving up for a wish.
 *
 * Starting a plan adds a repeating payment — "Put by · Headphones", the
 * month's share, on today's date each month — and logs this month's share
 * at once. From then on it is an ordinary repeating payment: logged on its
 * day, counted in the daily figure, drawn on the calendar. What has been
 * put by is the sum of those entries; when it reaches the price the
 * payment stops and Today says the thing is paid for.
 *
 * The money really leaves each month's figure — that is the point: it is
 * what makes the wish arrive, instead of only being predicted.
 */
export function useWishPlans() {
  const { settings, updateSettings } = useSettings();
  const all = useAllExpenses();
  const now = new Date();
  const { addExpense } = useExpenses(now.getMonth() + 1, now.getFullYear());
  const items = useMemo(() => settings.wishlist ?? [], [settings.wishlist]);
  const recurring = useMemo(() => settings.recurringExpenses ?? [], [settings.recurringExpenses]);
  const categoryIds = useMemo(
    () => getAllCategories(settings.customCategories, settings.hiddenDefaults).map((c) => c.id),
    [settings.customCategories, settings.hiddenDefaults],
  );

  const paymentOf = useCallback((item: WishItem) => recurring.find((r) => r.id === item.plan?.recurringId), [recurring]);

  /** Where each planned wish stands, by wish id. Empty until entries have loaded. */
  const states = useMemo(() => {
    const out = new Map<string, PlanState>();
    if (!all) return out;
    for (const item of items) {
      if (item.plan) out.set(item.id, planState(item, savedFor(item, all), paymentOf(item)));
    }
    return out;
  }, [all, items, paymentOf]);

  // Keep each payment honest: the last share is exactly what is left, and
  // a paid-for wish stops putting money by.
  useEffect(() => {
    if (!all) return;
    let changed = false;
    const next = recurring.map((r) => {
      const item = items.find((i) => i.plan?.recurringId === r.id);
      if (!item) return r;
      const fix = tendPlan(item, savedFor(item, all), r);
      if (!fix) return r;
      changed = true;
      return { ...r, ...fix };
    });
    if (changed) void updateSettings({ recurringExpenses: next });
  }, [all, items, recurring, updateSettings]);

  /** Start putting money by: this month's share now, the rest on this date each month. */
  const start = useCallback(
    async (item: WishItem, choice: PlanChoice) => {
      const now = new Date();
      const id = generateUUID();
      const payment = planPayment(item, choice.perMonth, id, categoryIds, now);
      const plan = { recurringId: id, perMonth: choice.perMonth, months: choice.months, startedAt: now.getTime() };
      await updateSettings({
        recurringExpenses: [...recurring, payment],
        wishlist: items.map((i) => (i.id === item.id ? { ...i, plan } : i)),
      });
      await addExpense({
        category: payment.category,
        amount: payment.amount,
        remark: payment.remark,
        day: now.getDate(),
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        isRecurring: true,
        recurringId: id,
      });
    },
    [categoryIds, recurring, items, updateSettings, addExpense],
  );

  const setActive = useCallback(
    (item: WishItem, active: boolean) => {
      const id = item.plan?.recurringId;
      if (!id) return;
      void updateSettings({ recurringExpenses: recurring.map((r) => (r.id === id ? { ...r, active } : r)) });
    },
    [recurring, updateSettings],
  );

  /** Bought: off the list, its payment gone. What was put by stays logged — it paid for it. */
  const done = useCallback(
    (item: WishItem) => {
      const id = item.plan?.recurringId;
      void updateSettings({
        wishlist: items.filter((i) => i.id !== item.id),
        recurringExpenses: id ? recurring.filter((r) => r.id !== id) : recurring,
      });
    },
    [items, recurring, updateSettings],
  );

  /**
   * Changed their mind: the plan ends and what was put by goes back — its
   * entries are deleted, so those months show the money as never spent.
   * The wish stays on the list, without a plan.
   */
  const giveBack = useCallback(
    async (item: WishItem) => {
      const id = item.plan?.recurringId;
      if (!id) return;
      const entries = (all ?? []).filter((e) => e.recurringId === id);
      await updateSettings({
        wishlist: items.map((i) => (i.id === item.id ? { ...i, plan: undefined } : i)),
        recurringExpenses: recurring.filter((r) => r.id !== id),
      });
      for (const e of entries) await deleteExpenseRecord(e.id);
    },
    [all, items, recurring, updateSettings],
  );

  return { states, paymentOf, start, pause: (i: WishItem) => setActive(i, false), resume: (i: WishItem) => setActive(i, true), done, giveBack, categoryOf: (i: WishItem) => wishCategory(i, categoryIds) };
}

