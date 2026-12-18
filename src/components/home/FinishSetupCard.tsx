"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useAddCategory } from "@/hooks/useAddCategory";
import { _getSnapshot as getSettingsSnapshot, isSeeded } from "@/hooks/settingsStore";
import { getAllCategories } from "@/lib/categories";
import { SETUP_CLOSED, ordinalDay, SETUP_NO_RECURRING, planStartMonth, setupCardState, setupReminder, withMarker, withoutMarker } from "@/lib/onboarding";
import { RuleForm } from "@/components/you/RuleForm";
import { useCurrency } from "@/hooks/useCurrency";
import { FREQUENCY_SHORT, nextOccurrence, shortDate } from "@/lib/recurring";
import type { RecurringExpense } from "@/types";
import "@/components/paper/paper.css";

/**
 * Today's "Finish setting up": one paper card, one form. It asks for the
 * fixed costs that come off your number (EMI, SIP, rent): name, amount, day,
 * category, how often. The category row holds the person's own categories
 * and a "+" that opens a name field right there, so nothing is made for them
 * and no second step is needed. After a save the card lists what was added,
 * with "Add another" and "Done"; Done closes it and `onRulesAdded` tells
 * Today, so the number can be shown dropping. "Not now" hides the card,
 * leaving a one-line reminder on Today (and You > Finish setting up) until
 * setup is done or the card is brought back.
 *
 * `onRulesTaskOpen` is told when the form is first used (so Today can keep
 * the number as it was). `onSession` says whether the card is mid-way (a cost
 * saved, Done not yet tapped), because the card's own "done" test is met by
 * the first save. `openCategoryNonce` opens the new-category field from
 * outside (Today's "+ Add your first category").
 */
export function FinishSetupCard({
  onRulesAdded,
  onRulesTaskOpen,
  onSession,
  openCategoryNonce = 0,
}: {
  onRulesAdded?: () => void;
  onRulesTaskOpen?: () => void;
  onSession?: (active: boolean) => void;
  openCategoryNonce?: number;
}) {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const addCategory = useAddCategory();
  const state = setupCardState(settings);
  const root = useRef<HTMLElement>(null);

  const [error, setError] = useState<string | null>(null);
  /** Costs saved since the card was opened; the card stays until Done. */
  const [added, setAdded] = useState(0);
  /** After a save the form steps aside for "Add another" / "Done". */
  const [formOpen, setFormOpen] = useState(true);
  const [formKey, setFormKey] = useState(0);
  const [started, setStarted] = useState(false);

  const visible = useMemo(() => getAllCategories(settings.customCategories, settings.hiddenDefaults), [settings.customCategories, settings.hiddenDefaults]);
  const rules = useMemo(() => settings.recurringExpenses ?? [], [settings.recurringExpenses]);
  const activeRules = rules.filter((r) => r.active);
  const mid = added > 0;

  const noteStarted = () => {
    if (started) return;
    setStarted(true);
    onRulesTaskOpen?.();
  };

  useEffect(() => {
    onSession?.(mid);
  }, [mid, onSession]);

  // Today's quick-log button: show the form with the new-category field open.
  const seen = useRef(openCategoryNonce);
  useEffect(() => {
    if (openCategoryNonce === seen.current) return;
    seen.current = openCategoryNonce;
    setFormOpen(true);
    noteStarted();
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    root.current?.scrollIntoView?.({ block: "center", behavior: reduce ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCategoryNonce]);

  const reminder = setupReminder(state);
  if (!state.show && !reminder && !mid) return null;

  const close = () => {
    void updateSettings({ dismissedRecurringSuggestions: withMarker(getSettingsSnapshot().dismissedRecurringSuggestions, SETUP_CLOSED) });
  };

  /** The reminder's link: the card comes back where it was. */
  const reopen = () => {
    void updateSettings({ dismissedRecurringSuggestions: withoutMarker(getSettingsSnapshot().dismissedRecurringSuggestions, SETUP_CLOSED) });
  };

  const noRecurring = () => {
    if (!isSeeded()) {
      setError("Couldn't reach your account yet. Try again in a moment.");
      return;
    }
    void updateSettings({ dismissedRecurringSuggestions: withMarker(getSettingsSnapshot().dismissedRecurringSuggestions, SETUP_NO_RECURRING) });
  };

  const saveRule = (r: RecurringExpense) => {
    const snap = getSettingsSnapshot();
    if (!isSeeded()) {
      setError("Couldn't reach your account yet. Try again in a moment.");
      return;
    }
    noteStarted();
    const recurringExpenses = [...(snap.recurringExpenses ?? []), r];
    void updateSettings({
      recurringExpenses,
      // In the month the app started from today, the estimate follows the fixed costs.
      ...planStartMonth(snap, { recurringExpenses }, new Date()),
    });
    setError(null);
    setAdded((n) => n + 1);
    setFormOpen(false);
  };

  const addAnother = () => {
    setFormKey((k) => k + 1);
    setFormOpen(true);
  };

  const done = () => {
    setFormOpen(true);
    setFormKey((k) => k + 1);
    setAdded(0);
    setStarted(false);
    onRulesAdded?.();
  };

  const duplicate = (r: RecurringExpense): string | null => {
    const n = r.remark.trim().toLowerCase();
    return activeRules.some((x) => (x.remark ?? "").trim().toLowerCase() === n) ? `${r.remark} is already on your list` : null;
  };

  return (
    <>
      {(state.show || mid) && (
        <section ref={root} className="es-finish" aria-label="Finish setting up" onFocusCapture={noteStarted}>
          <div className="es-finish-head">
            <p className="es-mono">FINISH SETTING UP</p>
          </div>
          <p className="es-finish-lede">EMI, SIP and rent come off your number first. Add what repeats.</p>

          {activeRules.length > 0 && (
            <div className="es-setup-added" aria-label="Added so far">
              <p className="es-mono es-setup-cap">ADDED</p>
              {activeRules.map((r) => {
                const next = nextOccurrence(r);
                return (
                  <div key={r.id}>
                    <span>
                      {r.remark}
                      <span className="es-setup-when">
                        {" · "}
                        {formatCurrency(r.amount)}
                        {" · "}
                        {r.frequency && r.frequency !== "monthly" ? `${FREQUENCY_SHORT[r.frequency]}${next ? `, next ${shortDate(next)}` : ""}` : r.day ? ordinalDay(r.day) : next ? shortDate(next) : ""}
                      </span>
                    </span>
                  </div>
                );
              })}
              <p className="es-setup-note">Change or remove these any time in You, under Repeating.</p>
            </div>
          )}

          {formOpen ? (
            <RuleForm key={formKey} setup rule={null} validate={duplicate} categories={visible} onAddCategory={addCategory} newCategoryNonce={openCategoryNonce} submitLabel="Save" onSave={saveRule} onCancel={() => {}} />
          ) : (
            <div className="es-setup-act">
              <button type="button" className="es-btn es-press es-setup-cta es-setup-quiet" onClick={addAnother}>
                Add another
              </button>
              <button type="button" className="es-btn es-press es-setup-cta" onClick={done}>
                Done
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="es-setup-note" style={{ color: "var(--over)" }}>
              {error}
            </p>
          )}
          {!mid && (
            <div className="es-finish-links">
              <button type="button" className="es-btn es-fr2-link es-setup-none" onClick={noRecurring}>
                Nothing repeats for me
              </button>
              <button type="button" className="es-btn es-finish-later" onClick={close}>
                Not now. It stays in You.
              </button>
            </div>
          )}
        </section>
      )}

      {reminder && !mid && (
        <button type="button" className="es-btn es-finish-nudge" onClick={reopen}>
          {reminder.text} <span className="es-finish-nudge-go">{reminder.action}</span>
        </button>
      )}
    </>
  );
}
