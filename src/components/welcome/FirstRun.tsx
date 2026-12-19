"use client";

import { useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useAuth } from "@/components/providers/AuthProvider";
import { SUPPORTED_CURRENCIES } from "@/lib/utils";
import { typedAmount } from "@/lib/money";
import { MAX_ENTRY_AMOUNT } from "@/lib/entryLimits";
import { FIRST_QUESTION, INCOME_EXAMPLE, clearPendingBudget, exampleIncome, planFirstRun, readPendingBudget, startShare } from "@/lib/onboarding";
import { _getSnapshot as getSettingsSnapshot, isSeeded, waitForSeeded } from "@/hooks/settingsStore";
import { Btn } from "@/components/you/parts";
import { MonthRing } from "@/components/paper/MonthRing";
import { NumberRing } from "@/components/paper/NumberRing";
import { IncomeWorking } from "./IncomeWorking";
import { FeatureStory, PencilTitle } from "./FeatureStory";
import { FEATURES, markStorySeen } from "@/lib/features";
import "@/components/paper/paper.css";
import "@/components/paper/folds.css";

/** Dispatched on window to open the first run again (Today's empty state). */
export const FIRST_RUN_EVENT = "es:first-run";
/** Dispatched on window to show the opening story on its own (You → What's in ExpenStream). */
export const TOUR_EVENT = "es:tour";

/**
 * Where it opens.
 *   intro  A new person with no budget yet: the story, then the questions.
 *   story  A new person who gave their budget on the sign-in screen: the
 *          story alone, then straight in.
 *   setup  The questions alone — Today's "no budget yet", or anyone who
 *          has already seen the story on this device.
 *   tour   The story alone, from You → "What's in ExpenStream".
 */
export type FirstRunStart = "intro" | "story" | "setup" | "tour";

/**
 * First run: what you get, and (only for someone who never answered) one
 * question.
 *
 *   0. What the app does for you, played as seven short scenes.
 *   1. "How much comes in each month?" Asked only when the sign-in screen did
 *      not already take it (no answer waiting, blocked storage, or Today's
 *      "no number" panel). The same words as the sign-in screen, from
 *      `FIRST_QUESTION`. The answer goes straight to Today: its ring is the
 *      reveal, so there is no second step.
 *
 * Categories and fixed costs are not asked here: Today's "Finish setting up"
 * card takes them, in the person's own time. A new account (`fresh`) starts
 * with no categories at all, so the one answer writes what comes in, this
 * month's own figure, hides the built-ins and marks that card due, in a
 * single settings write. The question is one markup laid out three ways, see
 * the ".es-fr2" notes in folds.css: the phone's single column, and an iPad's
 * card in portrait and in landscape.
 */
export function FirstRun({
  onDone,
  onCommit,
  start: startProp = "intro",
  fresh: freshProp = false,
}: {
  onDone: () => void;
  onCommit?: () => void;
  start?: FirstRunStart;
  /** A new account whose own settings have arrived: it starts with no categories. */
  fresh?: boolean;
}) {
  // Fixed for this showing: leaving the story marks it seen, which would
  // otherwise turn "intro" into "setup" halfway through.
  const [start] = useState(startProp);
  const [fresh] = useState(freshProp);
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const [now] = useState(() => new Date());

  const [step, setStep] = useState<0 | 1>(start === "setup" ? 1 : 0);
  /** The story's scene, for the pencilled heading above it. */
  const [scene, setScene] = useState(0);
  // The budget given on the sign-in screen waits here (per account) until this answer.
  const [pending] = useState(() => readPendingBudget(user?.id));
  const [code, setCode] = useState<string>(() => pending?.currency ?? (settings.currency || "INR"));
  const [picking, setPicking] = useState(false);
  const [income, setIncome] = useState("");
  /** Mid-month starts only: what has already gone out since the 1st. Blank is "not sure". */
  const [spent, setSpent] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === code) ?? SUPPORTED_CURRENCIES[0];
  const incomeValue = Number.parseFloat(income);
  const incomeOk = Number.isFinite(incomeValue) && incomeValue > 0 && incomeValue <= MAX_ENTRY_AMOUNT;
  const first = user?.name?.trim().split(/\s+/)[0];

  const monthName = now.toLocaleDateString("en", { month: "long" });
  const ex = exampleIncome(code);
  const rules = (settings.recurringExpenses ?? []).filter((r) => r.active);
  const spentValue = Number.parseFloat(spent);
  const spentKnown = Number.isFinite(spentValue) && spentValue >= 0 && spentValue <= MAX_ENTRY_AMOUNT ? spentValue : undefined;
  const asksSpent = now.getDate() > 2;
  const typedShare = incomeOk ? startShare({ income: incomeValue, rules, now, spentSoFar: asksSpent ? spentKnown : undefined }) : null;
  const exampleShare = startShare({ income: ex.value, rules, now });
  const ringP = now.getDate() / startShare({ income: 1, rules: [], now }).daysInMonth;

  const skip = () => {
    const snap = getSettingsSnapshot();
    const patch = planFirstRun(snap, { currency: code, fresh: fresh && isSeeded(), pendingSalary: pending?.salary, now: new Date(), spentSoFar: pending?.spentSoFar });
    if (Object.keys(patch).length) void updateSettings(patch);
    clearPendingBudget(user?.id);
    onDone();
  };

  /** Save the answer in one write; Today's ring is the reveal. */
  const commit = async () => {
    if (saving) return;
    setSaveError(null);
    setSaving(true);
    // Lists are saved whole, so never from a phone that has not yet taken the
    // account's own: that would replace its categories with ours.
    if (!isSeeded() && !(await waitForSeeded(10_000))) {
      setSaving(false);
      setSaveError("Couldn't reach your account yet. Your answer is kept. Try again.");
      return;
    }
    const updates = planFirstRun(getSettingsSnapshot(), { income: incomeValue, currency: code, fresh, now: new Date(), spentSoFar: asksSpent ? spentKnown : undefined });
    onCommit?.();
    void updateSettings(updates);
    clearPendingBudget(user?.id);
    setSaving(false);
    onDone();
  };

  return (
    <div className="es-home" style={{ position: "fixed", inset: 0, zIndex: 60, minHeight: 0, overflowY: "auto" }}>
      <main
        key={step}
        className={`es-page-in ${step === 0 ? "es-fr" : "es-fr2"}`}
        style={
          step === 0
            ? {
                minHeight: "100%",
                width: "100%",
                margin: "0 auto",
                boxSizing: "border-box",
                padding: "calc(24px + env(safe-area-inset-top, 0px)) 22px calc(22px + env(safe-area-inset-bottom, 0px))",
              }
            : undefined
        }
      >
        {step === 0 && (
          <>
            <p className="es-mono es-fr-kick" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)" }}>
              {start === "tour" ? "WHAT'S IN EXPENSTREAM" : `${first ? `HELLO, ${first.toUpperCase()}` : "WELCOME"} · HERE IS WHAT YOU GET`}
            </p>
            <div className="es-fr-q" style={{ margin: "clamp(12px, 4vh, 34px) 0 2px" }}>
              <h1 className="es-sr-only">{start === "tour" ? "What ExpenStream does" : "Here is what you get"}</h1>
              <PencilTitle text={FEATURES[scene].title} />
            </div>
            <p className="es-fr-note" style={{ margin: "0 0 16px", fontSize: 14, lineHeight: 1.45, color: "var(--ink-3)" }}>
              {start === "tour"
                ? "Tap for the next one, hold to pause."
                : start === "story"
                  ? "Half a minute to watch, then you're in."
                  : "Half a minute to watch, then one quick question."}
            </p>
            <div className="es-fr-paper">
              <FeatureStory onScene={setScene} />
            </div>

            <div className="es-fr-gap" style={{ flex: 1, minHeight: 24 }} />
            <div className="es-fr-act" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {start === "tour" ? (
                <Btn kind="ink" onClick={onDone}>
                  Back to the app
                </Btn>
              ) : start === "story" ? (
                <Btn
                  kind="ink"
                  onClick={() => {
                    markStorySeen();
                    onDone();
                  }}
                >
                  Take me to today
                </Btn>
              ) : (
                <>
                  <Btn
                    kind="ink"
                    onClick={() => {
                      markStorySeen();
                      setStep(1);
                    }}
                  >
                    Set up my month
                  </Btn>
                  <Btn
                    onClick={() => {
                      markStorySeen();
                      skip();
                    }}
                  >
                    I&apos;ll look around first
                  </Btn>
                </>
              )}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <Brand p={ringP} />
            <div className="es-fr2-grid">
              <div className="es-fr2-card">
                <p className="es-mono es-fr2-kick">YOUR MONTH</p>
                <h1 className="es-display es-fr2-h">{FIRST_QUESTION.question}</h1>
                <p className="es-fr2-body">{FIRST_QUESTION.body}</p>
                <label className="es-fr2-lab" htmlFor="es-fr-left">
                  <span className="es-mono es-fr2-cap">EACH MONTH</span>
                  <span className="es-fr2-field">
                    <span aria-hidden="true">{meta.symbol}</span>
                    <input
                      id="es-fr-left"
                      inputMode="decimal"
                      autoFocus
                      enterKeyHint="done"
                      value={income}
                      placeholder={INCOME_EXAMPLE[code] ?? INCOME_EXAMPLE.INR}
                      onChange={(e) => setIncome(typedAmount(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && incomeOk) void commit();
                      }}
                      aria-label={`${FIRST_QUESTION.aria}, in ${meta.label}`}
                      aria-describedby="es-fr-left-help"
                      className="es-bare"
                    />
                  </span>
                </label>
                <IncomeWorking
                  symbol={meta.symbol}
                  locale={meta.locale}
                  monthName={monthName}
                  typed={typedShare ? { rest: typedShare.budget, perDay: typedShare.perDay } : null}
                  example={exampleShare.perDay}
                />
                {asksSpent && incomeOk && (
                  <label className="es-fr2-lab" htmlFor="es-fr-spent">
                    <span className="es-mono es-fr2-cap">SINCE THE 1ST OF {monthName.toUpperCase()}, ABOUT HOW MUCH HAS GONE OUT?</span>
                    <span className="es-fr2-field">
                      <span aria-hidden="true">{meta.symbol}</span>
                      <input
                        id="es-fr-spent"
                        inputMode="decimal"
                        enterKeyHint="done"
                        value={spent}
                        placeholder="Not sure"
                        onChange={(e) => setSpent(typedAmount(e.target.value))}
                        aria-label={`Spent so far this month, in ${meta.label}. Leave empty if you are not sure.`}
                        className="es-bare"
                      />
                    </span>
                  </label>
                )}
                <p className="es-fr2-help" id="es-fr-left-help">
                  We share it over the rest of {monthName}. EMI, SIP and rent come off later. You can change it in You.
                </p>
                <div>
                  <button type="button" className="es-btn es-fr2-link es-fr2-cur" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
                    In {meta.label} · <span style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>change</span>
                  </button>
                  {picking && (
                    <div role="radiogroup" aria-label="Currency" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                      {SUPPORTED_CURRENCIES.map((c) => {
                        const on = c.code === code;
                        return (
                          <button
                            key={c.code}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className="es-btn es-press es-mono"
                            onClick={() => {
                              setCode(c.code);
                              setPicking(false);
                            }}
                            style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 12, background: on ? "var(--ink)" : "var(--card)", color: on ? "var(--paper)" : "var(--ink-2)" }}
                          >
                            {c.symbol} {c.code}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {saveError && (
                  <p role="alert" className="es-fr2-help" style={{ color: "var(--over)" }}>
                    {saveError}
                  </p>
                )}
                <div className="es-fr2-gap" />
                <div className="es-fr2-act">
                  <button type="button" className="es-btn es-press es-fr2-cta" onClick={() => void commit()} disabled={!incomeOk || saving}>
                    {FIRST_QUESTION.cta}
                  </button>
                  <div className="es-fr2-links">
                    {start === "intro" && (
                      <button type="button" className="es-btn es-fr2-link" onClick={() => setStep(0)}>
                        Back
                      </button>
                    )}
                    <button type="button" className="es-btn es-fr2-link" onClick={skip}>
                      Skip for now
                    </button>
                  </div>
                </div>
              </div>

              <div className="es-fr2-aside">
                <div className="es-fr2-ghost">
                  <NumberRing p={ringP} label="Your number appears next" className="es-numring-ghost">
                    <span className="es-display es-numring-q">{meta.symbol}?</span>
                  </NumberRing>
                  <p className="es-mono es-fr2-cap es-fr2-ghostcap">YOUR NUMBER APPEARS NEXT</p>
                </div>
                <div className="es-fr2-how">
                  <p className="es-mono es-fr2-cap">WHAT HAPPENS NEXT</p>
                  <ol>
                    <li>
                      <span className="es-mono" aria-hidden="true">1</span>
                      <div>
                        <strong>We share it over the days left</strong>
                        <span>Today gets its share, and so does every day after.</span>
                      </div>
                    </li>
                    <li>
                      <span className="es-mono" aria-hidden="true">2</span>
                      <div>
                        <strong>You add EMI, SIP and rent</strong>
                        <span>Your number comes down to what is really yours.</span>
                      </div>
                    </li>
                  </ol>
                </div>
              </div>
            </div>
            <Foot />
          </>
        )}
      </main>
    </div>
  );
}

/** The logo and name above the card: iPad only (the phone's first screen is the question). */
function Brand({ p }: { p: number }) {
  return (
    <header className="es-fr2-brand">
      <MonthRing p={p} size={32} />
      <span className="es-display">ExpenStream</span>
    </header>
  );
}

function Foot() {
  return <p className="es-mono es-fr2-foot">SPEND BY THE DAY · ONE NUMBER A DAY</p>;
}
