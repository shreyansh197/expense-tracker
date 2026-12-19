"use client";

import { useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useExpenses } from "@/hooks/useExpenses";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { useAuth } from "@/components/providers/AuthProvider";
import { authFetch, getActiveWorkspaceId } from "@/lib/authClient";
import { db, type IDBExpense } from "@/lib/db";
import { categoryLabel, fallbackCategory, getAllCategories } from "@/lib/categories";
import { autoMapHeaders, convertRow, parseCSV } from "@/lib/csvImport";
import { looksLikeCopy, spanLabel, splitDuplicates, toCopyCSV, withDateColumn } from "@/lib/dataCopy";
import { wipeLocalWorkspace } from "@/lib/localWipe";
import { loggedSinceFirst, planStartMonth, readSpentAnswer, readStartMarker } from "@/lib/onboarding";
import { _getSnapshot as getSettingsSnapshot } from "@/hooks/settingsStore";
import { useCurrency } from "@/hooks/useCurrency";
import type { ExpenseInput } from "@/types";
import { SubScreen } from "./SubScreen";
import { StatementImport, type StatementReader } from "./StatementImport";
import { ActionRow, Btn, Field, Group, Note, Said, Sheet, SheetActions, Stat } from "./parts";

const MAX_FILE = 10 * 1024 * 1024;
const WORD = "delete";

interface Ready {
  day: number;
  month: number;
  year: number;
  category: string;
  amount: number;
  currency?: string;
  remark?: string;
}

type Import =
  | { step: "idle" }
  | { step: "read"; file: string; fresh: Ready[]; already: number; bad: { line: number; why: string }[]; unmatched: number }
  | { step: "adding"; done: number; total: number }
  /** `sinceFirst`: the start month's days before sign-up were imported and are still a guess: their logged total, to offer as the answer. */
  | { step: "done"; added: number; already: number; failed: number; sinceFirst?: number };

async function liveRows(wid: string | null): Promise<IDBExpense[]> {
  if (!wid) return [];
  const rows = await db.expenses.where("workspaceId").equals(wid).toArray();
  return rows.filter((r) => !r.deletedAt);
}

/**
 * Your data: take a copy, bring one in, or delete it all.
 *
 * One page because they are one story — a copy is what you take before
 * the other two — and because the old screen got all three wrong. Its copy
 * held only the month on screen. Its import could not read its own copy.
 * Its delete emptied the server and left every entry on the phone.
 */
export function DataScreen() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { workspaces, activeWorkspaceId } = useAuth();
  const now = new Date();
  const { addExpense } = useExpenses(now.getMonth() + 1, now.getFullYear());
  const wid = getActiveWorkspaceId();

  const categories = getAllCategories(settings.customCategories, settings.hiddenDefaults);
  const label = (id: string) => categoryLabel(id, settings.customCategories);
  const fallbackId = fallbackCategory(categories.map((c) => c.id));
  const base = settings.currency ?? "INR";

  const summary = useDexieQuery(
    async () => {
      const rows = await liveRows(wid);
      return { count: rows.length, span: spanLabel(rows) };
    },
    [wid],
    { count: 0, span: null as string | null },
  );

  const owner = workspaces.find((w) => w.id === activeWorkspaceId)?.role === "OWNER";

  // ── take a copy ──
  const [copied, setCopied] = useState<string | null>(null);
  const takeCopy = async () => {
    const rows = await liveRows(wid);
    if (rows.length === 0) return setCopied("Nothing has been logged yet.");
    const csv = toCopyCSV(rows, label, base);
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    // On a phone or iPad, hand the file to the system share sheet (Files,
    // Mail, AirDrop…). Anywhere without one, save it as a download.
    try {
      const file = new File([csv], `expenstream-${stamp}.csv`, { type: "text/csv" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `ExpenStream ${stamp}` });
        return setCopied(`Shared expenstream-${stamp}.csv — ${rows.length.toLocaleString()} entries.`);
      }
    } catch (err) {
      // Closing the share sheet is not an error; anything else falls
      // through to a plain download.
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenstream-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCopied(`Saved expenstream-${stamp}.csv — ${rows.length.toLocaleString()} entries.`);
  };

  // ── bring a CSV in ──
  // One door for both kinds of file. A copy of the ledger (ours, or laid
  // out like it) goes back in as it is; a bank statement goes to the
  // statement reader, which guesses categories and asks about each row.
  // There used to be two rows for this, and nobody could tell them apart.
  const fileRef = useRef<HTMLInputElement>(null);
  const statementRef = useRef<StatementReader>(null);
  const bringIn = async (file: File) => {
    setReadError(null);
    if (categories.length === 0) return setReadError("Add a category first — imported rows need somewhere to go.");
    let head = "";
    try {
      head = (await file.slice(0, 4096).text()).split(/\r?\n/)[0] ?? "";
    } catch {
      return setReadError("Could not read that file.");
    }
    if (looksLikeCopy(head)) readFile(file);
    else statementRef.current?.read(file);
  };
  const [imp, setImp] = useState<Import>({ step: "idle" });
  /** The one "since the 1st" question after an import: unanswered, or Yes / No. */
  const [sinceAnswer, setSinceAnswer] = useState<"yes" | "no" | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  const readFile = (file: File) => {
    setReadError(null);
    if (file.size > MAX_FILE) return setReadError("That file is over 10 MB.");
    const reader = new FileReader();
    reader.onerror = () => setReadError("Could not read that file.");
    reader.onload = async () => {
      try {
        if (typeof reader.result !== "string") throw new Error("Could not read that file.");
        const raw = withDateColumn(parseCSV(reader.result));
        if (raw.length === 0) throw new Error("That file has no rows under its headers.");
        const mapping = autoMapHeaders(Object.keys(raw[0]));
        const fields = Object.values(mapping);
        if (!fields.includes("date") || !fields.includes("amount")) {
          throw new Error("Could not find a Date column and an Amount column. A copy taken above has both.");
        }
        const catKey = Object.entries(mapping).find(([, v]) => v === "category")?.[0];
        const names = Object.fromEntries(categories.map((c) => [c.id, c.label]));

        const ready: Ready[] = [];
        const bad: { line: number; why: string }[] = [];
        let unmatched = 0;
        raw.forEach((r, i) => {
          const row = convertRow(r, mapping, names);
          if (row.error || !row.date || !row.amount) {
            bad.push({ line: i + 2, why: (row.error ?? "Missing date or amount").trim() });
            return;
          }
          // convertRow files anything it cannot match under Miscellaneous
          // without saying so. Say so.
          const given = catKey ? (r[catKey] ?? "").trim().toLowerCase() : "";
          if (given && row.category === fallbackId && given !== fallbackId && given !== label(fallbackId).toLowerCase()) {
            unmatched++;
          }
          ready.push({
            ...row.date,
            category: row.category ?? fallbackId,
            amount: row.amount,
            currency: row.currency,
            remark: row.remark,
          });
        });

        const { fresh, already } = splitDuplicates(ready, await liveRows(wid));
        setImp({ step: "read", file: file.name, fresh, already: already.length, bad, unmatched });
      } catch (err) {
        setReadError(err instanceof Error ? err.message : "Could not read that file.");
      }
    };
    reader.readAsText(file);
  };

  /**
   * After an import that reached the start month's days before sign-up, while
   * those days are still a guess (no answer kept): the logged total for them,
   * to ask "Is this everything you spent since the 1st?" once.
   */
  const askSinceFirst = async (coveredBefore: boolean): Promise<number | undefined> => {
    if (!coveredBefore) return undefined;
    const snap = getSettingsSnapshot();
    const marker = readStartMarker(snap.dismissedRecurringSuggestions);
    if (!marker || readSpentAnswer(snap.dismissedRecurringSuggestions, marker.key) !== undefined) return undefined;
    const total = loggedSinceFirst(snap.dismissedRecurringSuggestions, await liveRows(wid), base);
    if (total === null) return undefined;
    // Only when a Yes would change something (this month, its own figure still the estimate's).
    return Object.keys(planStartMonth(snap, { spentSoFar: total }, new Date())).length ? total : undefined;
  };

  const commit = async (rows: Ready[], already: number) => {
    let added = 0;
    let failed = 0;
    const marker = readStartMarker(settings.dismissedRecurringSuggestions);
    let coveredBefore = false;
    setImp({ step: "adding", done: 0, total: rows.length });
    for (const r of rows) {
      const input: ExpenseInput = {
        category: r.category,
        amount: r.amount,
        currency: r.currency ?? base,
        day: r.day,
        month: r.month,
        year: r.year,
        remark: r.remark,
        isRecurring: false,
      };
      try {
        await addExpense(input);
        added++;
        if (marker && r.year === marker.date.getFullYear() && r.month === marker.date.getMonth() + 1 && r.day < marker.date.getDate()) {
          coveredBefore = true;
        }
      } catch {
        failed++;
      }
      if ((added + failed) % 25 === 0) setImp({ step: "adding", done: added + failed, total: rows.length });
    }
    const sinceFirst = await askSinceFirst(coveredBefore).catch(() => undefined);
    setSinceAnswer(null);
    setImp({ step: "done", added, already, failed, sinceFirst });
  };

  /** Yes: the logged total is the answer to "since the 1st". */
  const keepSinceFirst = (total: number) => {
    const patch = planStartMonth(getSettingsSnapshot(), { spentSoFar: total }, new Date());
    if (Object.keys(patch).length) void updateSettings(patch);
  };

  // ── delete everything ──
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);

  const deleteAll = async () => {
    if (!wid || typed.trim().toLowerCase() !== WORD) return;
    setDeleting(true);
    setDelError(null);
    try {
      const res = await authFetch(`/api/workspaces/${wid}/data`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "The server would not delete it. Nothing was removed.");
      }
      // Only once the server has let go: wiping first and failing after
      // would leave the server with everything and the phone with nothing.
      await wipeLocalWorkspace(wid);
      window.location.assign("/");
    } catch (err) {
      setDelError(err instanceof Error ? err.message : "Could not delete. Nothing was removed.");
      setDeleting(false);
    }
  };

  const importing = imp.step !== "idle";

  return (
    <SubScreen title="Your data">
      <Stat label="Kept for you" value={summary.count.toLocaleString()} caption={summary.span ? `entries, ${summary.span}` : "entries"} />
      <Group label="A copy of everything" aside={summary.span ?? undefined}>
        <ActionRow
          label="Save a copy"
          sub={`${summary.count.toLocaleString()} entries, as a spreadsheet`}
          value="CSV"
          onClick={() => void takeCopy()}
        />
        <span id="import" aria-hidden="true" style={{ display: "block", scrollMarginTop: 80 }} />
        {categories.length === 0 ? (
          <Note>Add a category first — imported rows need somewhere to go.</Note>
        ) : (
          <ActionRow
            label="Bring in a CSV"
            sub="A copy you saved, or your bank's statement. Read on this phone; nothing is added twice."
            onClick={() => fileRef.current?.click()}
          />
        )}
      </Group>
      <StatementImport ref={statementRef} />
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void bringIn(f);
          e.target.value = "";
        }}
      />
      {copied && <Said tone={copied.startsWith("There is") ? "err" : "ok"}>{copied}</Said>}
      {readError && <Said tone="err">{readError}</Said>}

      {owner && (
        <Group>
          <ActionRow
            tone="danger"
            label="Delete everything"
            sub="Entries, budget, categories and repeating payments"
            onClick={() => {
              setTyped("");
              setDelError(null);
              setConfirming(true);
            }}
          />
        </Group>
      )}

      <Sheet
        open={importing}
        onClose={() => imp.step !== "adding" && setImp({ step: "idle" })}
        title={imp.step === "done" ? "Done" : "From your copy"}
      >
        {imp.step === "read" && (
          <>
            <p className="es-mono" style={{ fontSize: 11.5, color: "var(--ink-3)", margin: "6px 0 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {imp.file}
            </p>
            <Tally n={imp.fresh.length} what="new" strong />
            {imp.already > 0 && <Tally n={imp.already} what="already here — skipped" />}
            {imp.bad.length > 0 && <Tally n={imp.bad.length} what="could not be read" warn />}
            {imp.bad.slice(0, 3).map((b) => (
              <Note key={b.line} style={{ margin: "4px 0 0 58px" }}>
                Line {b.line}: {b.why}
              </Note>
            ))}
            {imp.unmatched > 0 && (
              <Note style={{ color: "var(--over)", marginTop: 10 }}>
                {imp.unmatched} with a category you do not have will go in {label(fallbackId)}.
              </Note>
            )}
            <SheetActions>
              <Btn kind="ink" disabled={imp.fresh.length === 0} onClick={() => void commit(imp.fresh, imp.already)} style={{ flex: 1 }}>
                {imp.fresh.length ? `Add ${imp.fresh.length.toLocaleString()}` : "Nothing new"}
              </Btn>
              <Btn onClick={() => setImp({ step: "idle" })}>Cancel</Btn>
            </SheetActions>
          </>
        )}
        {imp.step === "adding" && (
          <div style={{ margin: "22px 0 8px" }} role="status">
            <div style={{ height: 3, background: "var(--rule-2)", borderRadius: 2, overflow: "hidden" }}>
              <div style={{ height: 3, width: `${(100 * imp.done) / Math.max(1, imp.total)}%`, background: "var(--ink)", transition: "width .3s" }} />
            </div>
            <p className="es-mono" style={{ fontSize: 12, color: "var(--ink-3)", margin: "10px 0 0" }}>
              {imp.done.toLocaleString()} / {imp.total.toLocaleString()}
            </p>
          </div>
        )}
        {imp.step === "done" && (
          <>
            <Said tone={imp.failed ? "err" : "ok"}>
              Added {imp.added.toLocaleString()}.{imp.already ? ` Skipped ${imp.already.toLocaleString()} already here.` : ""}
              {imp.failed ? ` ${imp.failed.toLocaleString()} could not be saved — bring the file in again to retry them.` : ""}
            </Said>
            {imp.sinceFirst !== undefined && sinceAnswer === null && (
              <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px dashed var(--rule)" }}>
                <p style={{ fontSize: 14.5, lineHeight: 1.45, margin: 0 }}>
                  Is this everything you spent since the 1st? <b>{formatCurrency(imp.sinceFirst)}</b> before you started.
                </p>
                <Note>Yes, and Today counts it instead of the guess for those days.</Note>
                <SheetActions>
                  <Btn
                    kind="ink"
                    onClick={() => {
                      keepSinceFirst(imp.sinceFirst!);
                      setSinceAnswer("yes");
                    }}
                    style={{ flex: 1 }}
                  >
                    Yes, that&apos;s everything
                  </Btn>
                  <Btn onClick={() => setSinceAnswer("no")}>Not everything</Btn>
                </SheetActions>
              </div>
            )}
            {sinceAnswer === "yes" && <Said tone="ok">Kept. Today counts it for the days before you started.</Said>}
            <SheetActions>
              <Btn kind="ink" onClick={() => setImp({ step: "idle" })} style={{ flex: 1 }}>
                Done
              </Btn>
            </SheetActions>
          </>
        )}
      </Sheet>

      <Sheet open={confirming} onClose={() => !deleting && setConfirming(false)} title="Delete everything?">
        <p style={{ fontSize: 14.5, lineHeight: 1.5, margin: "10px 0 0" }}>
          All <b>{summary.count.toLocaleString()}</b> entries, your budget, categories and repeating payments — from the server and this phone.
        </p>
        {/* Honest about the limit: the server hard-deletes, so another phone
            is never told. Deleting there too wipes its copy. */}
        <Note>On another phone too? Delete there as well, or its copy can sync back. No undo.</Note>
        <Field label={`Type “${WORD}”`} value={typed} onChange={setTyped} autoComplete="off" autoFocus onEnter={() => void deleteAll()} />
        {delError && <Said tone="err">{delError}</Said>}
        <SheetActions>
          <Btn kind="danger" disabled={typed.trim().toLowerCase() !== WORD || deleting} onClick={() => void deleteAll()} style={{ flex: 1 }}>
            {deleting ? "Deleting…" : "Delete everything"}
          </Btn>
          <Btn onClick={() => setConfirming(false)} disabled={deleting}>
            Cancel
          </Btn>
        </SheetActions>
      </Sheet>
    </SubScreen>
  );
}

function Tally({ n, what, strong, warn }: { n: number; what: string; strong?: boolean; warn?: boolean }) {
  return (
    <p style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "8px 0 0", fontSize: 14 }}>
      <span
        className="es-mono"
        style={{ minWidth: 48, textAlign: "right", fontWeight: strong ? 600 : 400, color: warn ? "var(--over)" : "var(--ink)" }}
      >
        {n.toLocaleString()}
      </span>
      <span style={{ color: strong ? "var(--ink)" : "var(--ink-3)" }}>{what}</span>
    </p>
  );
}
