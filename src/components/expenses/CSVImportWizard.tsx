"use client";

import { useState, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Upload, X, Check, AlertTriangle, ChevronDown } from "lucide-react";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { getAllCategories } from "@/lib/categories";
import { fromMinor, toMinor } from "@/lib/money";
import type { ExpenseInput } from "@/types";
import { parse } from "date-fns";

// ── CSV parsing ────────────────────────────────────────────────────────────────

/**
 * RFC 4180 tokenizer: quoted fields (with embedded commas, quotes and newlines),
 * empty fields, CRLF/CR/LF line endings and a leading BOM. Blank lines are dropped.
 */
function tokenizeCSV(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let closedQuote = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch !== '"') field += ch;
      else if (src[i + 1] === '"') { field += '"'; i++; }
      else { inQuotes = false; closedQuote = true; }
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      closedQuote = false;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      closedQuote = false;
    } else {
      if (closedQuote) {
        if (ch === " " || ch === "\t") continue;
        throw new Error("Unexpected text after a quoted CSV field");
      }
      if (ch === '"') throw new Error("Unexpected quote in a CSV field");
      field += ch;
    }
  }
  if (inQuotes) throw new Error("Unterminated quoted CSV field");
  row.push(field);
  rows.push(row);
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** @internal exported for testing only */
export function parseCSV(text: string): Record<string, string>[] {
  const lines = tokenizeCSV(text);
  if (lines.length < 2) return [];
  const headers = lines[0].map((h) => h.trim().toLowerCase());
  if (headers.some((h) => !h) || new Set(headers).size !== headers.length) {
    throw new Error("CSV headers must be non-empty and unique");
  }
  return lines.slice(1).map((vals, index) => {
    if (vals.length !== headers.length) {
      throw new Error(`CSV row ${index + 2} has ${vals.length} columns; expected ${headers.length}`);
    }
    const row: Record<string, string> = Object.create(null);
    headers.forEach((h, i) => {
      row[h] = (vals[i] ?? "").trim();
    });
    return row;
  });
}

// ── Column mapping ─────────────────────────────────────────────────────────────

export type MappedField = "date" | "amount" | "category" | "remark" | "currency" | "__ignore__";

const FIELD_OPTIONS: { value: MappedField; label: string }[] = [
  { value: "__ignore__", label: "— ignore —" },
  { value: "date", label: "Date (YYYY-MM-DD)" },
  { value: "amount", label: "Amount" },
  { value: "category", label: "Category" },
  { value: "remark", label: "Remark / Note" },
  { value: "currency", label: "Currency" },
];

/** @internal exported for testing only */
export function autoMapHeaders(headers: string[]): Record<string, MappedField> {
  const map: Record<string, MappedField> = Object.create(null);
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("date") || lower === "day") map[h] = "date";
    else if (lower.includes("amount") || lower.includes("price") || lower.includes("cost")) map[h] = "amount";
    else if (lower.includes("category") || lower.includes("type")) map[h] = "category";
    else if (lower.includes("remark") || lower.includes("note") || lower.includes("desc")) map[h] = "remark";
    else if (lower.includes("currency") || lower.includes("cur")) map[h] = "currency";
    else map[h] = "__ignore__";
  }
  return map;
}

// ── Row preview & conversion ───────────────────────────────────────────────────

interface ParsedRow {
  raw: Record<string, string>;
  date?: { day: number; month: number; year: number };
  amount?: number;
  category?: string;
  remark?: string;
  currency?: string;
  error?: string;
}

// Limits mirror what the sync server accepts (see syncCommitSchema); anything
// outside them would be saved locally but rejected on every sync attempt.
const MAX_AMOUNT = 10_000_000;
const MAX_REMARK_LENGTH = 255;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

function isRealDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(year, month, 0).getDate();
}

/** @internal exported for testing only */
export function convertRow(raw: Record<string, string>, mapping: Record<string, MappedField>, categoryMap: Record<string, string>): ParsedRow {
  const result: ParsedRow = { raw };

  // Date
  const dateVal = Object.entries(mapping).find(([, v]) => v === "date")?.[0];
  if (dateVal && raw[dateVal]) {
    const str = raw[dateVal];
    const parts = str.split(/[-/]/).map(Number);
    if (/^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(str) && !parts.some(isNaN)) {
      // Numeric formats: YYYY-MM-DD, then DD/MM/YYYY, then MM/DD/YYYY. Never fall back
      // to the Date constructor here — it silently rolls Feb 30 over into March.
      const candidates: [number, number, number][] =
        parts[0] > 999 ? [[parts[0], parts[1], parts[2]]] : [[parts[2], parts[1], parts[0]], [parts[2], parts[0], parts[1]]];
      const match = candidates.find(([y, m, d]) => isRealDate(y, m, d));
      if (match) result.date = { day: match[2], month: match[1], year: match[0] };
    } else {
      const text = str.replace(/,/g, "");
      const date = ["MMMM d yyyy", "MMM d yyyy", "d MMMM yyyy", "d MMM yyyy"]
        .map((format) => parse(text, format, new Date(2000, 0, 1)))
        .find((candidate) => !isNaN(candidate.getTime()));
      if (date && isRealDate(date.getFullYear(), date.getMonth() + 1, date.getDate())) {
        result.date = { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
      }
    }
    if (!result.date) result.error = `Invalid date: "${str}"`;
  }

  // Amount
  const amtKey = Object.entries(mapping).find(([, v]) => v === "amount")?.[0];
  if (amtKey && raw[amtKey]) {
    const text = raw[amtKey];
    const amountText = text.trim().replace(/^[\p{Sc}]\s*/u, "");
    const validFormat = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amountText);
    const cleaned = amountText.replace(/,/g, "");
    const parsed = parseFloat(cleaned);
    const n = Number.isFinite(parsed) ? fromMinor(toMinor(parsed)) : NaN; // round to whole minor units
    const valid = validFormat && n > 0 && n <= MAX_AMOUNT;
    if (valid) result.amount = n;
    else result.error = (result.error ?? "") + ` Invalid amount: "${text}"`;
  } else result.error = (result.error ?? "") + " Amount is required";

  // Category — try to match by label (case-insensitive)
  const catKey = Object.entries(mapping).find(([, v]) => v === "category")?.[0];
  if (catKey && raw[catKey]) {
    const catLabel = raw[catKey].toLowerCase().trim();
    const matched = Object.entries(categoryMap).find(([, label]) => label.toLowerCase() === catLabel)?.[0]
      ?? Object.entries(categoryMap).find(([id]) => id.toLowerCase() === catLabel)?.[0];
    result.category = matched ?? "miscellaneous";
  } else {
    result.category = "miscellaneous";
  }

  // Remark
  const remKey = Object.entries(mapping).find(([, v]) => v === "remark")?.[0];
  if (remKey && raw[remKey]) {
    if (raw[remKey].length > MAX_REMARK_LENGTH) {
      result.error = (result.error ?? "") + ` Remark exceeds ${MAX_REMARK_LENGTH} characters`;
    } else result.remark = raw[remKey];
  }

  // An absent currency uses the default; an invalid supplied value is an error.
  const curKey = Object.entries(mapping).find(([, v]) => v === "currency")?.[0];
  if (curKey && raw[curKey]) {
    if (/^[A-Za-z]{3}$/.test(raw[curKey])) result.currency = raw[curKey].toUpperCase();
    else result.error = (result.error ?? "") + ` Invalid currency: "${raw[curKey]}"`;
  }

  return result;
}

// ── Main component ─────────────────────────────────────────────────────────────

interface CSVImportWizardProps {
  month: number;
  year: number;
  onClose: () => void;
}

type Step = "upload" | "map" | "preview" | "done";

export function CSVImportWizard({ month, year, onClose }: CSVImportWizardProps) {
  const { addExpense } = useExpenses(month, year);
  const { settings } = useSettings();
  const allCategories = getAllCategories(settings.customCategories, settings.hiddenDefaults);
  const categoryMap = Object.fromEntries(allCategories.map((c) => [c.id, c.label]));

  const [step, setStep] = useState<Step>("upload");
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, MappedField>>({});
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState(0);
  const [importError, setImportError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((file: File) => {
    setImportError("");
    if (file.size > 10 * 1024 * 1024) {
      setImportError("CSV files must be 10 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        if (typeof e.target?.result !== "string") throw new Error("Could not read the CSV file.");
        const rows = parseCSV(e.target.result);
        if (!rows.length) throw new Error("The CSV file has no expense rows.");
        const hdrs = Object.keys(rows[0]);
        setRawRows(rows);
        setHeaders(hdrs);
        setMapping(autoMapHeaders(hdrs));
        setStep("map");
      } catch (err) {
        setImportError(err instanceof Error ? err.message : "Could not parse the CSV file.");
      }
    };
    reader.onerror = () => setImportError("Could not read the CSV file. Please try again.");
    reader.readAsText(file);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.name.endsWith(".csv")) handleFile(file);
  }, [handleFile]);

  const handlePreview = () => {
    const rows = rawRows.map((r) => convertRow(r, mapping, categoryMap));
    setParsedRows(rows);
    setStep("preview");
  };

  const handleImport = async () => {
    setImporting(true);
    setImportError("");
    let count = importedCount;
    let index = 0;
    const defaultDate = { day: 1, month, year };
    try {
      for (;index < parsedRows.length;index++) {
        const row = parsedRows[index];
        // Same rule the preview uses: rows flagged as errors are skipped, not guessed at.
        if (!row.amount || row.error) continue;
        const d = row.date ?? defaultDate;
        const input: ExpenseInput = {
          category: (row.category as string) ?? "miscellaneous",
          amount: row.amount,
          currency: row.currency ?? settings.currency,
          day: d.day,
          month: d.month,
          year: d.year,
          remark: row.remark,
          isRecurring: false,
        };
        await addExpense(input);
        count++;
      }
      setImportedCount(count);
      setStep("done");
    } catch (err) {
      console.error("[csv-import] Import failed", err);
      setImportedCount(count);
      setParsedRows(parsedRows.slice(index));
      setImportError(`Import stopped after ${count} expenses. Saved rows will not be imported again. Please retry the remaining rows.`);
    } finally {
      setImporting(false);
    }
  };

  const validRows = parsedRows.filter((r) => r.amount && !r.error);
  const errorRows = parsedRows.filter((r) => r.error);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden"
        style={{ background: "var(--surface-primary)", maxHeight: "90vh", overflowY: "auto" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--border-color)" }}>
          <h2 className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>Import from CSV</h2>
          <button onClick={onClose} className="p-1 rounded-full hover:bg-[var(--surface-secondary)]" aria-label="Close">
            <X size={16} style={{ color: "var(--text-muted)" }} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {importError && <p role="alert" className="text-sm" style={{ color: "var(--danger-text)" }}>{importError}</p>}
          {/* Step indicator */}
          <div className="flex items-center gap-1">
            {(["upload", "map", "preview", "done"] as Step[]).map((s, i) => (
              <div key={s} className="flex items-center gap-1 flex-1">
                <div
                  className="h-1.5 flex-1 rounded-full transition-colors"
                  style={{
                    background: ["upload", "map", "preview", "done"].indexOf(step) >= i
                      ? "var(--accent)"
                      : "var(--surface-secondary)",
                  }}
                />
              </div>
            ))}
          </div>

          {/* ── Step 1: Upload ── */}
          {step === "upload" && (
            <div
              className="border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-colors hover:border-[var(--accent)]"
              style={{ borderColor: "var(--border-color)" }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={32} className="mx-auto mb-3" style={{ color: "var(--text-muted)" }} />
              <p className="text-sm font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                Drop your CSV file here
              </p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                or click to browse · Any column order, auto-detected
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
              />
            </div>
          )}

          {/* ── Step 2: Map columns ── */}
          {step === "map" && (
            <div className="space-y-3">
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Map your CSV columns to expense fields. Auto-detected below — adjust if needed.
              </p>
              {headers.map((h) => (
                <div key={h} className="flex items-center gap-3">
                  <span className="text-xs font-medium flex-1 truncate" style={{ color: "var(--text-secondary)" }}>
                    {h}
                    <span className="ml-2 opacity-50 text-[0.6rem]">
                      e.g. &quot;{rawRows[0]?.[h]}&quot;
                    </span>
                  </span>
                  <div className="relative">
                    <select
                      value={mapping[h] ?? "__ignore__"}
                      onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value as MappedField }))}
                      className="text-xs rounded-lg pl-2 pr-6 py-1.5 border appearance-none"
                      style={{ background: "var(--surface-secondary)", borderColor: "var(--border-color)", color: "var(--text-primary)" }}
                    >
                      {FIELD_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <ChevronDown size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-muted)" }} />
                  </div>
                </div>
              ))}
              <button
                onClick={handlePreview}
                className="w-full rounded-xl py-2.5 text-sm font-semibold text-white"
                style={{ background: "var(--accent)" }}
              >
                Preview {rawRows.length} rows →
              </button>
            </div>
          )}

          {/* ── Step 3: Preview ── */}
          {step === "preview" && (
            <div className="space-y-3">
              <div className="flex gap-3 text-xs">
                <span className="font-semibold" style={{ color: "var(--accent)" }}>✓ {validRows.length} valid</span>
                {errorRows.length > 0 && (
                  <span className="font-semibold" style={{ color: "var(--danger)" }}>✗ {errorRows.length} errors (will skip)</span>
                )}
              </div>
              <div className="rounded-xl overflow-hidden border" style={{ borderColor: "var(--border-color)" }}>
                <div className="overflow-auto max-h-64">
                  <table className="w-full text-xs">
                    <thead style={{ background: "var(--surface-secondary)" }}>
                      <tr>
                        <th className="text-left px-3 py-2" style={{ color: "var(--text-muted)" }}>Date</th>
                        <th className="text-left px-3 py-2" style={{ color: "var(--text-muted)" }}>Amount</th>
                        <th className="text-left px-3 py-2" style={{ color: "var(--text-muted)" }}>Category</th>
                        <th className="text-left px-3 py-2" style={{ color: "var(--text-muted)" }}>Remark</th>
                        <th className="px-3 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {parsedRows.slice(0, 20).map((row, i) => (
                        <tr key={i} className="border-t" style={{ borderColor: "var(--border-color)", opacity: row.error ? 0.5 : 1 }}>
                          <td className="px-3 py-1.5" style={{ color: "var(--text-secondary)" }}>
                            {row.date ? `${row.date.year}-${String(row.date.month).padStart(2,"0")}-${String(row.date.day).padStart(2,"0")}` : "—"}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums font-medium" style={{ color: "var(--text-primary)" }}>
                            {row.amount?.toLocaleString() ?? "—"}
                          </td>
                          <td className="px-3 py-1.5" style={{ color: "var(--text-secondary)" }}>
                            {categoryMap[row.category ?? ""] ?? row.category ?? "—"}
                          </td>
                          <td className="px-3 py-1.5 truncate max-w-[100px]" style={{ color: "var(--text-muted)" }}>
                            {row.remark ?? ""}
                          </td>
                          <td className="px-3 py-1.5 text-center">
                            {row.error
                              ? <AlertTriangle size={12} style={{ color: "var(--danger)" }} />
                              : <Check size={12} style={{ color: "var(--accent)" }} />}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsedRows.length > 20 && (
                    <p className="text-center text-xs py-2" style={{ color: "var(--text-muted)" }}>
                      … and {parsedRows.length - 20} more rows
                    </p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setStep("map")}
                  className="flex-1 rounded-xl py-2.5 text-sm font-medium border"
                  style={{ borderColor: "var(--border-color)", color: "var(--text-secondary)" }}
                >
                  Back
                </button>
                <button
                  onClick={handleImport}
                  disabled={importing || validRows.length === 0}
                  className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ background: "var(--accent)" }}
                >
                  {importing ? "Importing…" : `Import ${validRows.length} expenses`}
                </button>
              </div>
            </div>
          )}

          {/* ── Step 4: Done ── */}
          {step === "done" && (
            <div className="text-center py-6 space-y-3">
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center mx-auto"
                style={{ background: "var(--accent-soft, #D4EDDF)" }}
              >
                <Check size={28} style={{ color: "var(--accent)" }} />
              </div>
              <p className="text-base font-bold" style={{ color: "var(--text-primary)" }}>
                {importedCount} expenses imported
              </p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                They&apos;re now in your expense list and will sync across devices.
              </p>
              <button
                onClick={onClose}
                className="rounded-xl px-8 py-2.5 text-sm font-semibold text-white"
                style={{ background: "var(--accent)" }}
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
