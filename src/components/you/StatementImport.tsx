"use client";

import { useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useExpenses } from "@/hooks/useExpenses";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useCurrency } from "@/hooks/useCurrency";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { db } from "@/lib/db";
import { getAllCategories } from "@/lib/categories";
import { getAllowanceAfter } from "@/lib/dayLedger";
import { subMoney, sumMoney } from "@/lib/money";
import { buildReview, readStatement, StatementError, type ReviewRow } from "@/lib/statementImport";
import { homeColor } from "@/components/home/palette";
import { ActionRow, Btn, Note, Said, Sheet } from "./parts";
import "@/components/paper/folds.css";
import { markDiscovered } from "@/lib/discover";

/** A statement is a month or two of transactions; anything bigger is not one. */
const MAX_FILE = 5 * 1024 * 1024;

type Step =
  | { step: "idle" }
  | { step: "review"; file: string; rows: ReviewRow[]; credits: number; unreadable: number }
  | { step: "adding"; done: number; total: number }
  | { step: "done"; added: number; failed: number };

interface Choice {
  on: boolean;
  /** The category picked by hand; otherwise the guess, or Miscellaneous. */
  category: string | null;
}

const MONTH_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * Catch up from a statement: the one automation the app allows.
 *
 * The file is read here, on the phone, and never uploaded — only the
 * entries the person ticks are saved, the same way a typed one is. Every
 * row starts ticked except those that match something already logged.
 * A row the app could not place says so ("PICK ONE") instead of quietly
 * filing it under Miscellaneous.
 */
export function StatementImport() {
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { ctx } = useMonthContext();
  const now = new Date();
  const { addExpense } = useExpenses(now.getMonth() + 1, now.getFullYear());
  const categories = useMemo(
    () => getAllCategories(settings.customCategories, settings.hiddenDefaults),
    [settings.customCategories, settings.hiddenDefaults],
  );
  const label = (id: string) => categories.find((c) => c.id === id)?.label ?? id;
  const money = (n: number) => formatCurrency(n);

  const fileRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<Step>({ step: "idle" });
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [picking, setPicking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = (file: File) => {
    setError(null);
    if (file.size > MAX_FILE) return setError("That file is over 5 MB. Export a shorter date range.");
    const reader = new FileReader();
    reader.onerror = () => setError("Could not read that file.");
    reader.onload = async () => {
      try {
        if (typeof reader.result !== "string") throw new StatementError("Could not read that file.");
        const parsed = readStatement(reader.result);
        if (parsed.lines.length === 0) {
          throw new StatementError(
            parsed.credits > 0 ? "Everything in that file is money coming in. Nothing to add." : "No spends found in that file.",
          );
        }
        const wid = getActiveWorkspaceId();
        const existing = wid ? (await db.expenses.where("workspaceId").equals(wid).toArray()).filter((r) => !r.deletedAt) : [];
        const rows = buildReview(parsed, existing, categories);
        const initial: Record<number, Choice> = {};
        for (const r of rows) initial[r.key] = { on: !r.alreadyId, category: null };
        setChoices(initial);
        setState({ step: "review", file: file.name, rows, credits: parsed.credits, unreadable: parsed.unreadable });
      } catch (err) {
        setError(err instanceof StatementError ? err.message : "Could not read that file.");
      }
    };
    reader.readAsText(file);
  };

  const categoryOf = (r: ReviewRow): string => {
    const c = choices[r.key];
    if (c?.category) return c.category;
    return r.guess.kind === "sure" || r.guess.kind === "maybe" ? r.guess.category : "miscellaneous";
  };

  const tagOf = (r: ReviewRow): { text: string; tone: "ink" | "warn" | "dim" } => {
    if (r.alreadyId) return { text: "ALREADY LOGGED", tone: "dim" };
    const c = choices[r.key];
    if (c?.category) return { text: label(c.category).toUpperCase(), tone: "ink" };
    if (r.guess.kind === "sure") return { text: label(r.guess.category).toUpperCase(), tone: "ink" };
    if (r.guess.kind === "maybe") return { text: r.guess.hint, tone: "warn" };
    return { text: "PICK ONE", tone: "warn" };
  };

  const review = state.step === "review" ? state : null;
  const picked = review ? review.rows.filter((r) => choices[r.key]?.on) : [];
  const already = review ? review.rows.filter((r) => r.alreadyId).length : 0;
  const thisMonth = sumMoney(picked.filter((r) => r.month === now.getMonth() + 1 && r.year === now.getFullYear()).map((r) => r.amount));
  const after =
    ctx && thisMonth > 0 && ctx.forecast.remainingDays > 0
      ? getAllowanceAfter(subMoney(ctx.spine.headroom, ctx.spine.overBy), ctx.forecast.remainingDays, thisMonth)
      : null;

  const span = useMemo(() => {
    if (!review || review.rows.length === 0) return "";
    const a = review.rows[0];
    const b = review.rows[review.rows.length - 1];
    const name = (m: number) => new Date(2000, m - 1, 1).toLocaleString("en", { month: "long" });
    if (a.month === b.month && a.year === b.year) return `${a.day}–${b.day} ${name(a.month)}`;
    return `${a.day} ${name(a.month)} – ${b.day} ${name(b.month)}`;
  }, [review]);

  const commit = async () => {
    if (!review) return;
    const rows = review.rows.filter((r) => choices[r.key]?.on);
    let added = 0;
    let failed = 0;
    setState({ step: "adding", done: 0, total: rows.length });
    for (const r of rows) {
      try {
        await addExpense({
          category: categoryOf(r),
          amount: r.amount,
          currency: settings.currency ?? "INR",
          day: r.day,
          month: r.month,
          year: r.year,
          remark: r.merchant,
          isRecurring: false,
        });
        added++;
      } catch {
        failed++;
      }
      if ((added + failed) % 20 === 0) setState({ step: "adding", done: added + failed, total: rows.length });
    }
    setState({ step: "done", added, failed });
    if (added > 0) markDiscovered("import");
  };

  const close = () => {
    if (state.step === "adding") return;
    setState({ step: "idle" });
    setPicking(null);
  };

  return (
    <>
      <span id="statement" aria-hidden="true" style={{ display: "block", scrollMarginTop: 80 }} />
      <ActionRow
        label="Catch up from a statement"
        sub="The CSV your bank gives you. Read here, never uploaded."
        onClick={() => fileRef.current?.click()}
      />
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) read(f);
          e.target.value = "";
        }}
      />
      {error && <Said tone="err">{error}</Said>}

      <Sheet open={state.step !== "idle"} onClose={close} title={state.step === "done" ? "Done" : "From the statement"}>
        {review && (
          <>
            <p className="es-mono" style={{ margin: "2px 0 0", fontSize: 11, color: "var(--ink-3)" }}>
              {review.rows.length} FOUND{already ? ` · ${already} ALREADY HERE` : ""}
              {review.credits ? ` · ${review.credits} IN, SKIPPED` : ""}
            </p>
            <p style={{ margin: "4px 0 10px", fontSize: 15, fontWeight: 650 }}>{span}</p>

            <div className="es-tear-top" style={{ ["--tear-fill" as string]: "var(--card)" }} />
            <div style={{ background: "var(--card)", padding: "0 12px" }}>
              {review.rows.map((r) => {
                const c = choices[r.key];
                const tag = tagOf(r);
                const cat = categoryOf(r);
                return (
                  <div key={r.key} style={{ borderBottom: "1px dashed var(--rule)", opacity: c?.on ? 1 : 0.5 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 56 }}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={!!c?.on}
                        aria-label={`Add ${r.merchant}, ${money(r.amount)}, ${r.day} ${MONTH_SHORT[r.month - 1]}`}
                        className="es-btn"
                        onClick={() => setChoices((all) => ({ ...all, [r.key]: { ...all[r.key], on: !all[r.key]?.on } }))}
                        style={{ width: 44, height: 44, display: "grid", placeItems: "center", flex: "none", marginLeft: -8 }}
                      >
                        <span
                          aria-hidden="true"
                          style={{ width: 20, height: 20, borderRadius: 6, border: "1.5px solid var(--edge)", background: c?.on ? "var(--ink)" : "transparent", color: "var(--paper)", display: "grid", placeItems: "center", fontSize: 13 }}
                        >
                          {c?.on ? "✓" : ""}
                        </span>
                      </button>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.merchant}</span>
                        <button
                          type="button"
                          className="es-btn es-mono"
                          disabled={!!r.alreadyId}
                          aria-expanded={picking === r.key}
                          aria-label={`Category for ${r.merchant}: ${tag.text.toLowerCase()}. Change it`}
                          onClick={() => setPicking((p) => (p === r.key ? null : r.key))}
                          style={{
                            fontSize: 11,
                            marginTop: 2,
                            minHeight: 24,
                            color: "var(--ink-3)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          {r.day} {MONTH_SHORT[r.month - 1]} ·{" "}
                          {!r.alreadyId && <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: homeColor(cat, categories.find((x) => x.id === cat)) }} />}
                          <span style={{ color: tag.tone === "warn" ? "var(--over)" : undefined }}>{tag.text}</span>
                          {!r.alreadyId && " ▾"}
                        </button>
                      </span>
                      <span className="es-mono" style={{ fontSize: 14, flex: "none" }}>{money(r.amount)}</span>
                    </div>
                    {picking === r.key && (
                      <div role="radiogroup" aria-label={`Category for ${r.merchant}`} style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "0 0 12px 36px" }}>
                        {categories.map((m) => {
                          const on = cat === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              className="es-btn es-press"
                              onClick={() => {
                                setChoices((all) => ({ ...all, [r.key]: { on: true, category: m.id } }));
                                setPicking(null);
                              }}
                              style={{ height: 32, padding: "0 10px", borderRadius: 9, fontSize: 12.5, fontWeight: 600, border: `1px solid ${on ? "var(--ink)" : "var(--rule)"}`, background: on ? "var(--ink)" : "transparent", color: on ? "var(--paper)" : "var(--ink-2)", display: "inline-flex", alignItems: "center", gap: 6 }}
                            >
                              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: homeColor(m.id, m) }} />
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="es-tear-bottom" style={{ ["--tear-fill" as string]: "var(--card)" }} />

            {review.unreadable > 0 && <Note>{review.unreadable} lines in the file were not transactions (totals, balances) and were skipped.</Note>}

            <div style={{ position: "sticky", bottom: -22, margin: "14px -20px -22px", padding: "12px 20px calc(18px + env(safe-area-inset-bottom, 0px))", background: "var(--raised)", borderTop: "1px solid var(--rule)" }}>
              {after !== null && (
                <p style={{ margin: "0 0 10px", fontSize: 13.5, color: "var(--ink-2)" }}>
                  Adding these moves today&apos;s number to <b>{after >= 0 ? `${formatCurrency(Math.floor(after))} a day` : "past your month"}</b>.
                </p>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <Btn kind="ink" disabled={picked.length === 0} onClick={() => void commit()} style={{ flex: 1 }}>
                  {picked.length ? `Add ${picked.length} ${picked.length === 1 ? "entry" : "entries"}` : "Nothing ticked"}
                </Btn>
                <Btn onClick={close}>Cancel</Btn>
              </div>
            </div>
          </>
        )}

        {state.step === "adding" && (
          <div style={{ margin: "22px 0 8px" }} role="status">
            <div style={{ height: 3, background: "var(--rule-2)", borderRadius: 2, overflow: "hidden" }}>
              <div style={{ height: 3, width: `${(100 * state.done) / Math.max(1, state.total)}%`, background: "var(--ink)", transition: "width .3s" }} />
            </div>
            <p className="es-mono" style={{ fontSize: 12, color: "var(--ink-3)", margin: "10px 0 0" }}>
              {state.done} / {state.total}
            </p>
          </div>
        )}

        {state.step === "done" && (
          <>
            <Said tone={state.failed ? "err" : "ok"}>
              Added {state.added}.
              {state.failed ? ` ${state.failed} could not be saved — bring the file in again; what is already here is skipped.` : ""}
            </Said>
            <div style={{ marginTop: 16 }}>
              <Btn kind="ink" onClick={close} style={{ width: "100%" }}>
                Done
              </Btn>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}
