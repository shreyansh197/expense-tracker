"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSettings } from "@/hooks/useSettings";
import { useExpenses } from "@/hooks/useExpenses";
import { useAuth } from "@/components/providers/AuthProvider";
import { SUPPORTED_CURRENCIES } from "@/lib/utils";
import { getAllCategories } from "@/lib/categories";
import { nextSwatch, categoryId } from "@/lib/categorySwatches";
import { schedule } from "@/lib/recurring";
import { addMoney, fromMinor, subMoney, sumMoney, toMinor } from "@/lib/money";
import { FIXED_SUGGESTIONS, categoryForFixed, cleanName, dayOfMonth } from "@/lib/fixedCosts";
import { AmountField, Btn, Field } from "@/components/you/parts";
import { FeatureStory, PencilTitle } from "./FeatureStory";
import { FEATURES, markStorySeen } from "@/lib/features";
import type { CategoryMeta, RecurringExpense } from "@/types";
import "@/components/paper/paper.css";
import "@/components/paper/folds.css";

interface FixedRow {
  key: string;
  name: string;
  day: number;
  amount: number;
}

const MAX_AMOUNT = 10_000_000;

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

function ordinalDay(d: number): string {
  const s = d % 100 >= 11 && d % 100 <= 13 ? "TH" : (["TH", "ST", "ND", "RD"][d % 10] ?? "TH");
  return `${d}${s}`;
}

/**
 * First run: what you get, then three questions.
 *
 *   0. What the app does for you, played as seven short scenes — so the
 *      questions that follow have a reason, and nothing it can do stays
 *      a secret.
 *   1. What lands in your account each month?
 *   2. What goes out whatever happens? (rent, EMI, SIP — each becomes a
 *      repeating payment that logs itself)
 *   3. The number: what is left a day, for the days left in this month.
 *
 * The old first run asked for a "budget", which is a number nobody knows.
 * What comes in, and what is already spoken for, everyone knows; the app
 * can work the rest out, and the third screen shows it doing so with the
 * same arithmetic Today uses, so the number never changes on arrival.
 */
export function FirstRun({ onDone, onCommit, start: startProp = "intro" }: { onDone: () => void; onCommit?: () => void; start?: FirstRunStart }) {
  // Fixed for this showing: leaving the story marks it seen, which would
  // otherwise turn "intro" into "setup" halfway through.
  const [start] = useState(startProp);
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const router = useRouter();
  const now = useMemo(() => new Date(), []);
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const { expenses } = useExpenses(month, year);

  const [step, setStep] = useState<0 | 1 | 2 | 3>(start === "setup" ? 1 : 0);
  /** The story's scene, for the pencilled heading above it. */
  const [scene, setScene] = useState(0);
  const [code, setCode] = useState<string>(settings.currency || "INR");
  const [picking, setPicking] = useState(false);
  const [income, setIncome] = useState("");
  const [rows, setRows] = useState<FixedRow[]>([]);
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [amount, setAmount] = useState("");
  const [rowError, setRowError] = useState<string | null>(null);

  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === code) ?? SUPPORTED_CURRENCIES[0];
  const money = (n: number) => `${meta.symbol}${Math.round(n).toLocaleString(meta.locale)}`;
  const incomeValue = Number.parseFloat(income);
  const incomeOk = Number.isFinite(incomeValue) && incomeValue > 0 && incomeValue <= MAX_AMOUNT;
  const first = user?.name?.trim().split(/\s+/)[0];

  const spokenFor = sumMoney(rows.map((r) => r.amount));
  const daysInMonth = new Date(year, month, 0).getDate();
  const today = now.getDate();
  const daysLeft = daysInMonth - today;
  // What was already logged this month before these answers were saved.
  // Frozen at that moment: the rules start logging themselves as soon as
  // they exist (rent due on the 5th is logged on the 12th), and counting
  // those as spent AND as spoken for would show half the real number.
  const [spentAtCommit, setSpentAtCommit] = useState<number | null>(null);
  const spentSoFar = spentAtCommit ?? sumMoney(expenses.filter((e) => !e.deletedAt && !e.recurringId).map((e) => e.amount));
  const yours = incomeOk ? subMoney(subMoney(incomeValue, spokenFor), spentSoFar) : 0;
  const perDay = daysLeft > 0 ? Math.floor(yours / daysLeft) : yours;

  const addRow = () => {
    const n = cleanName(name);
    const a = Number.parseFloat(amount);
    const d = dayOfMonth(day) ?? today;
    if (!n) return setRowError("Give it a name — Rent, SIP, Internet.");
    if (!Number.isFinite(a) || a <= 0) return setRowError("How much is it?");
    if (a > MAX_AMOUNT) return setRowError("That is more than one entry can hold.");
    setRows((r) => [...r, { key: crypto.randomUUID(), name: n, day: d, amount: fromMinor(toMinor(a)) }]);
    setName("");
    setDay("");
    setAmount("");
    setRowError(null);
  };

  const skip = () => {
    if (code !== settings.currency) void updateSettings({ currency: code });
    onDone();
  };

  /** Save everything at once, so the third screen shows what Today will. */
  const commit = () => {
    const categories = getAllCategories(settings.customCategories ?? [], settings.hiddenDefaults ?? []);
    const custom: CategoryMeta[] = [...(settings.customCategories ?? [])];
    const rules: RecurringExpense[] = [];
    for (const r of rows) {
      let cat = categoryForFixed(r.name, [...categories, ...custom]);
      if (!cat) {
        const color = nextSwatch(custom.map((c) => c.color));
        cat = categoryId(r.name);
        custom.push({ id: cat, label: r.name, color, bgColor: `${color}20`, icon: "Tag" });
      }
      rules.push({
        id: crypto.randomUUID(),
        category: cat,
        amount: r.amount,
        remark: r.name,
        frequency: "monthly",
        active: true,
        ...schedule("monthly", { day: r.day }),
      });
    }
    const updates: Parameters<typeof updateSettings>[0] = { salary: fromMinor(toMinor(incomeValue)) };
    if (code !== settings.currency) updates.currency = code;
    if (rules.length) updates.recurringExpenses = [...(settings.recurringExpenses ?? []), ...rules];
    if (custom.length !== (settings.customCategories ?? []).length) updates.customCategories = custom;
    onCommit?.();
    setSpentAtCommit(spentSoFar);
    void updateSettings(updates);
    setStep(3);
  };

  const logFirst = () => {
    onDone();
    if (window.location.pathname === "/") {
      setTimeout(() => document.querySelector<HTMLElement>('button[aria-label="Log a spend"]')?.click(), 380);
    } else {
      router.push("/?action=add");
    }
  };

  const kicker = (n: number) => (
    <p className="es-mono es-fr-kick" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)", display: "flex", justifyContent: "space-between" }}>
      <span>{n === 1 && first && start === "setup" ? `HELLO, ${first.toUpperCase()}` : "SETTING UP"}</span>
      <span aria-label={`Step ${n} of 3`}>{n} / 3</span>
    </p>
  );

  return (
    <div className="es-home" style={{ position: "fixed", inset: 0, zIndex: 60, minHeight: 0, overflowY: "auto" }}>
      <main
        key={step}
        className="es-page-in es-fr"
        style={{
          minHeight: "100%",
          width: "100%",
          margin: "0 auto",
          boxSizing: "border-box",
          padding: "calc(24px + env(safe-area-inset-top, 0px)) 22px calc(22px + env(safe-area-inset-bottom, 0px))",
        }}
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
                  : "Half a minute to watch, then three quick questions."}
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
            {kicker(1)}
            <h1 className="es-display es-fr-q" style={{ margin: "clamp(20px, 6vh, 48px) 0 18px", fontSize: 34, lineHeight: 1.05, letterSpacing: "-1.1px" }}>
              What lands in your account each month?
            </h1>
            <div className="es-fr-paper">
            <div style={{ borderRadius: 4, overflow: "hidden" }}>
              <div className="es-tear-top" />
              {/* One line to write on: plain paper, no ruling to cross the figure. */}
              <div style={{ background: "var(--card)", padding: "8px 18px 18px" }}>
                <AmountField label="Write it here" symbol={meta.symbol} value={income} onChange={setIncome} autoFocus onEnter={() => incomeOk && setStep(2)} placeholder="55000" />
                <p style={{ margin: "12px 0 0", fontSize: 13.5, lineHeight: 1.45, color: "var(--ink-3)" }}>
                  Roughly is fine. If the number moves every month, put an ordinary one.
                </p>
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <button type="button" className="es-btn" aria-expanded={picking} onClick={() => setPicking((p) => !p)} style={{ fontSize: 13.5, color: "var(--ink-3)", padding: "6px 0" }}>
                In {meta.label} · <span style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>change</span>
              </button>
              {picking && (
                <div role="radiogroup" aria-label="Currency" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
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
                        style={{ height: 36, padding: "0 12px", borderRadius: 10, fontSize: 12, background: on ? "var(--ink)" : "var(--card)", color: on ? "var(--paper)" : "var(--ink-2)" }}
                      >
                        {c.symbol} {c.code}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            </div>

            <div className="es-fr-gap" style={{ flex: 1, minHeight: 24 }} />
            <div className="es-fr-act" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Btn kind="ink" onClick={() => setStep(2)} disabled={!incomeOk}>
                {incomeOk ? "Next" : "Type an amount"}
              </Btn>
              {start === "intro" ? <Btn onClick={() => setStep(0)}>Back</Btn> : <Btn onClick={skip}>I&apos;ll do this later</Btn>}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {kicker(2)}
            <h1 className="es-display es-fr-q" style={{ margin: "clamp(18px, 5vh, 40px) 0 4px", fontSize: 32, lineHeight: 1.05, letterSpacing: "-1px" }}>
              What goes out whatever happens?
            </h1>
            <p className="es-fr-note" style={{ margin: "0 0 14px", fontSize: 14, color: "var(--ink-3)" }}>Rent, EMI, SIP, subscriptions. Each one logs itself on its day.</p>

            <div className="es-fr-paper">
            <div style={{ borderRadius: 4, overflow: "hidden" }}>
              <div className="es-tear-top" />
              <div className="es-ruled" style={{ ["--ruled-row" as string]: "50px", padding: "0 16px" }}>
                {rows.map((r) => (
                  <div key={r.key} style={{ display: "flex", alignItems: "center", gap: 10, height: 51 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</span>
                    <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{ordinalDay(r.day)}</span>
                    <span className="es-mono" style={{ fontSize: 14, minWidth: 76, textAlign: "right" }}>{money(r.amount)}</span>
                    <button
                      type="button"
                      className="es-btn es-hit"
                      aria-label={`Remove ${r.name}`}
                      onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
                      style={{ width: 32, height: 32, color: "var(--ink-3)", fontSize: 18 }}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <div style={{ padding: "6px 0 14px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                    {FIXED_SUGGESTIONS.filter((s) => !rows.some((r) => r.name.toLowerCase() === s.toLowerCase())).slice(0, 6).map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="es-btn es-press"
                        onClick={() => setName(s)}
                        aria-pressed={name === s}
                        style={{ height: 32, padding: "0 11px", borderRadius: 9, fontSize: 12.5, fontWeight: 600, border: `1px solid ${name === s ? "var(--ink)" : "var(--rule)"}`, background: name === s ? "var(--ink)" : "transparent", color: name === s ? "var(--paper)" : "var(--ink-2)" }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 64px", gap: 12 }}>
                    <Field label="What is it" value={name} onChange={setName} placeholder="Rent" maxLength={40} />
                    <Field label="Day" value={day} onChange={(v) => setDay(v.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" placeholder={String(today)} mono />
                  </div>
                  <AmountField label="How much" symbol={meta.symbol} value={amount} onChange={setAmount} onEnter={addRow} />
                  {rowError && (
                    <p role="alert" style={{ margin: "8px 0 0", fontSize: 13, color: "var(--over)" }}>
                      {rowError}
                    </p>
                  )}
                  <button type="button" className="es-btn es-press" onClick={addRow} style={{ marginTop: 12, height: 40, fontSize: 14, fontWeight: 650 }}>
                    + Add {cleanName(name) || "it"}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 10 }}>
              <div className="es-tear-top" style={{ ["--tear-fill" as string]: "var(--ink)" }} />
              <div style={{ background: "var(--ink)", color: "var(--paper)", padding: "10px 16px 12px", display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <span className="es-mono" style={{ fontSize: 11 }}>SPOKEN FOR</span>
                <span className="es-display" style={{ fontSize: 24 }}>{money(spokenFor)}</span>
              </div>
            </div>
            </div>

            <div className="es-fr-gap" style={{ flex: 1, minHeight: 20 }} />
            <div className="es-fr-act" style={{ display: "flex", gap: 10 }}>
              <Btn onClick={() => setStep(1)}>Back</Btn>
              <Btn kind="ink" onClick={commit} style={{ flex: 1 }}>
                {rows.length ? "Next" : "Nothing fixed — next"}
              </Btn>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p className="es-mono es-fr-kick" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)" }}>
              {now.toLocaleDateString("en", { weekday: "long" }).toUpperCase()} · DAY {today} OF {daysInMonth}
            </p>
            <div className="es-fr-q" style={{ margin: "clamp(28px, 9vh, 72px) 0 0", display: "flex", alignItems: "flex-start" }}>
              <span className="es-display" style={{ fontSize: 30, margin: "12px 4px 0 0" }}>
                {meta.symbol}
              </span>
              <span className="es-display es-fr-big" style={{ fontSize: "clamp(64px, 22vw, 92px)", lineHeight: 1, letterSpacing: "-3px", color: perDay < 0 ? "var(--over)" : "var(--ink)" }}>
                {Math.abs(perDay).toLocaleString(meta.locale)}
              </span>
            </div>
            <p className="es-fr-note" style={{ margin: "6px 0 0", fontSize: 16, color: "var(--ink-2)" }}>
              {perDay < 0
                ? "over, before the month has started — the fixed costs are more than what comes in"
                : daysLeft > 0
                  ? `a day, for ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`
                  : "for today, the last day of the month"}
            </p>

            <div className="es-fr-paper es-fr-card">
            <Spine income={incomeOk ? incomeValue : 0} spent={spentSoFar} spoken={spokenFor} />
            <div className="es-mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--ink-3)", marginTop: 8 }}>
              <span>SPENT</span>
              <span>SPOKEN FOR</span>
              <span style={{ color: "var(--ink)" }}>YOURS · {money(Math.max(0, yours))}</span>
            </div>

            <p style={{ margin: "26px 0 0", fontSize: 15.5, lineHeight: 1.5, maxWidth: 340 }}>
              This is the only number the app will ask you to watch. Everything else is detail.
            </p>
            </div>

            <div className="es-fr-gap" style={{ flex: 1, minHeight: 24 }} />
            <div className="es-fr-act">
              <Btn kind="ink" onClick={logFirst} style={{ width: "100%" }}>
                Log the first thing
              </Btn>
              <p style={{ margin: "12px 0 0", fontSize: 12.5, color: "var(--ink-3)", textAlign: "center" }}>
                No bank login. No SMS. You write it down, and the app does the arithmetic.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/** Spent solid, spoken-for outlined, yours bare paper — the same bar Month draws. */
function Spine({ income, spent, spoken }: { income: number; spent: number; spoken: number }) {
  const total = Math.max(income, addMoney(spent, spoken), 1);
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / total) * 100)).toFixed(2)}%`;
  return (
    <div
      role="img"
      aria-label={`Of what comes in, ${Math.round((spent / total) * 100)}% spent, ${Math.round((spoken / total) * 100)}% spoken for, the rest yours`}
      style={{ marginTop: 26, height: 18, borderRadius: 4, background: "var(--card)", boxShadow: "inset 0 0 0 1px var(--rule)", display: "flex", overflow: "hidden" }}
    >
      <span style={{ width: pct(spent), background: "var(--ink)" }} />
      <span
        style={{
          width: pct(spoken),
          background: "repeating-linear-gradient(135deg, transparent 0 5px, var(--edge) 5px 6px)",
          boxShadow: "inset 0 0 0 1.5px var(--edge)",
          animation: "es-bar-in .8s cubic-bezier(.2,.9,.3,1) .2s backwards",
        }}
      />
    </div>
  );
}
