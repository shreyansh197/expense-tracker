import { csvTextField } from "@/lib/exportSafety";
import { toMinor } from "@/lib/money";

/**
 * Taking a copy of the ledger, and bringing one back in.
 *
 * The headers are chosen to be read back by the importer's own auto-mapping
 * (`autoMapHeaders`), so a copy taken here imports with no questions asked.
 * The old export wrote Day, Month, Year, Category… and the old importer read
 * column two as the category — so every row it had exported came back as
 * the year, in Miscellaneous.
 */
export const COPY_HEADERS = ["Date", "Category", "Amount", "Currency", "Note"] as const;

export interface CopyRow {
  year: number;
  month: number;
  day: number;
  category: string;
  amount: number;
  currency?: string | null;
  remark?: string | null;
  createdAt?: number;
}

function iso(r: Pick<CopyRow, "year" | "month" | "day">): string {
  return `${r.year}-${String(r.month).padStart(2, "0")}-${String(r.day).padStart(2, "0")}`;
}

/**
 * Every entry, oldest first, as a CSV a spreadsheet opens and this app
 * imports.
 *
 * - Starts with a byte-order mark: without it, Excel on Windows reads UTF-8
 *   as the local code page, and ₹ and every non-English name turn to noise.
 * - CRLF line ends, as RFC 4180 has it.
 * - Text cells go through `csvTextField`, which defuses a note beginning
 *   with = + - @ before a spreadsheet can run it as a formula.
 */
export function toCopyCSV(rows: readonly CopyRow[], label: (category: string) => string, baseCurrency: string): string {
  const sorted = [...rows].sort(
    (a, b) => a.year - b.year || a.month - b.month || a.day - b.day || (a.createdAt ?? 0) - (b.createdAt ?? 0),
  );
  const lines = [
    COPY_HEADERS.join(","),
    ...sorted.map((r) =>
      [
        iso(r),
        csvTextField(label(r.category)),
        String(r.amount),
        r.currency || baseCurrency,
        csvTextField(r.remark ?? ""),
      ].join(","),
    ),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Same day, same category, same amount to the paisa, same note. */
export function fingerprint(r: Pick<CopyRow, "year" | "month" | "day" | "category" | "amount" | "remark">): string {
  return `${iso(r)}|${r.category}|${toMinor(r.amount)}|${(r.remark ?? "").trim().toLowerCase()}`;
}

/**
 * Split incoming rows into ones that are new and ones already in the ledger.
 *
 * Counted, not just matched: two identical coffees on the same day are two
 * entries, so a file with three of them against a ledger holding two adds
 * one. This is what makes importing the same copy twice harmless — the old
 * importer had no check at all and doubled everything.
 */
export function splitDuplicates<T extends Parameters<typeof fingerprint>[0]>(
  incoming: readonly T[],
  existing: readonly Parameters<typeof fingerprint>[0][],
): { fresh: T[]; already: T[] } {
  const have = new Map<string, number>();
  for (const e of existing) {
    const k = fingerprint(e);
    have.set(k, (have.get(k) ?? 0) + 1);
  }
  const fresh: T[] = [];
  const already: T[] = [];
  for (const r of incoming) {
    const k = fingerprint(r);
    const n = have.get(k) ?? 0;
    if (n > 0) {
      have.set(k, n - 1);
      already.push(r);
    } else {
      fresh.push(r);
    }
  }
  return { fresh, already };
}

/** "Mar 2024 – Dec 2026", or one month, or nothing. */
export function spanLabel(rows: readonly Pick<CopyRow, "year" | "month">[]): string | null {
  if (rows.length === 0) return null;
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows) {
    const k = r.year * 12 + (r.month - 1);
    if (k < lo) lo = k;
    if (k > hi) hi = k;
  }
  const fmt = (k: number) => `${M[k % 12]} ${Math.floor(k / 12)}`;
  return lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`;
}

/**
 * Give rows from the old monthly export a Date column.
 *
 * The old screen wrote Day, Month and Year as three columns, one month per
 * file — so anyone who kept those has a folder of them. The importer only
 * understands a single date column, and would read "Day" as one and reject
 * every row as an invalid date. Joining the three here lets those files
 * come in like any other.
 */
export function withDateColumn(rows: Record<string, string>[]): Record<string, string>[] {
  if (rows.length === 0) return rows;
  const keys = Object.keys(rows[0]);
  if (keys.includes("date") || !["day", "month", "year"].every((k) => keys.includes(k))) return rows;
  return rows.map(({ day, month, year, ...rest }) => ({
    ...rest,
    date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  }));
}

/**
 * Is this CSV a copy of a ledger (ours, or a spreadsheet laid out like it)
 * rather than a bank statement? A copy names its Category column; a bank
 * never does — it has a narration and a debit and a credit instead. That
 * one header is what decides which reader gets the file.
 */
export function looksLikeCopy(headerLine: string): boolean {
  const cells = headerLine
    .replace(/^\uFEFF/, "")
    .split(/[,;\t]/)
    .map((c) => c.trim().replace(/^"|"$/g, "").trim().toLowerCase());
  const has = (name: string) => cells.includes(name);
  return has("category") && cells.some((c) => c.includes("date")) && cells.some((c) => c.includes("amount"));
}
