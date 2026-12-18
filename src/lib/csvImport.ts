import { parse } from "date-fns";
import { fromMinor, toMinor } from "@/lib/money";
import { fallbackCategory } from "@/lib/categories";

/*
 * Reading a CSV of expenses: tokenising, guessing which column is which,
 * and turning a row into something that can be saved.
 *
 * Pure, and kept out of the import wizard component so a screen that only
 * needs to read a file does not have to load the wizard's dialog, portal
 * and icon set to do it. The wizard re-exports these, so imports of them
 * from there keep working.
 */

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

export interface ParsedRow {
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

  // Category — try to match by label (case-insensitive). Anything else goes to
  // Miscellaneous, or to the first visible category when that is hidden.
  const fallback = fallbackCategory(Object.keys(categoryMap));
  const catKey = Object.entries(mapping).find(([, v]) => v === "category")?.[0];
  if (catKey && raw[catKey]) {
    const catLabel = raw[catKey].toLowerCase().trim();
    const matched = Object.entries(categoryMap).find(([, label]) => label.toLowerCase() === catLabel)?.[0]
      ?? Object.entries(categoryMap).find(([id]) => id.toLowerCase() === catLabel)?.[0];
    result.category = matched ?? fallback;
  } else {
    result.category = fallback;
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
