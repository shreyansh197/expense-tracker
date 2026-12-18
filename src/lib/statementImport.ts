/**
 * Catching up from a bank statement.
 *
 * The only automation the app allows itself: a CSV the person downloaded from
 * their own bank, read on the phone and never uploaded. Every Indian bank
 * lays the file out differently, so nothing here assumes a layout. It finds
 * the header row (often under a page of account details), works out which
 * column is the date, the description and the money going out, skips money
 * coming in, names the merchant from the description, guesses a category
 * where the description makes it obvious, and marks anything that matches
 * an entry already logged. Nothing is added until the person says so.
 */

import type { CategoryMeta, Expense } from "@/types";
import { fromMinor, subMoney, toMinor } from "./money";
import { fallbackCategory } from "./categories";

const MAX_AMOUNT = 10_000_000;
const MAX_ROWS = 5_000;
const HEADER_SCAN = 60;

export interface StatementLine {
  /** Row number in the file, 1-based, for error messages. */
  line: number;
  day: number;
  month: number;
  year: number;
  amount: number;
  narration: string;
}

export interface StatementRead {
  lines: StatementLine[];
  /** Money that came in: salary, refunds. Not expenses, so left out. */
  credits: number;
  /** Rows under the header that could not be read as a transaction. */
  unreadable: number;
}

export class StatementError extends Error {}

// ── Columns ──────────────────────────────────────────────────────

interface Columns {
  date: number;
  narration: number;
  debit: number | null;
  credit: number | null;
  /** A single signed or Dr/Cr-marked amount column. */
  amount: number | null;
  /** A column that says Dr or Cr. */
  drcr: number | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z/]+/g, " ").trim();

function findColumn(headers: string[], tests: RegExp[], taken: Set<number>): number | null {
  for (const t of tests) {
    const i = headers.findIndex((h, k) => !taken.has(k) && t.test(h));
    if (i >= 0) return i;
  }
  return null;
}

function mapColumns(row: string[]): Columns | null {
  const h = row.map(norm);
  const taken = new Set<number>();
  const take = (tests: RegExp[]) => {
    const i = findColumn(h, tests, taken);
    if (i !== null) taken.add(i);
    return i;
  };
  // Transaction date before value date: it is when the money was spent.
  const date = take([/^(txn|tran|transaction|trans) ?date/, /^date$/, /\bdate\b/]);
  // The Dr/Cr marker first, so "Debit / Credit" is not read as a debit column.
  const drcr = take([/^(dr ?\/ ?cr|cr ?\/ ?dr)$/, /^(debit ?\/ ?credit|credit ?\/ ?debit)$/, /^(txn |transaction )?type$/]);
  const debit = take([/withdraw/, /^debit(?!.*\/)/, /\bdebit\b(?!.*\/)/, /^dr( amount)?$/, /paid out/]);
  const credit = take([/deposit/, /^credit(?!.*\/)/, /\bcredit\b(?!.*\/)/, /^cr( amount)?$/, /paid in/]);
  const amount = debit === null ? take([/amount/, /^amt/, /\binr\b/]) : null;
  const narration = take([/narration/, /description/, /particular/, /details/, /remark/, /^transaction$/, /merchant/]);
  if (date === null || narration === null || (debit === null && amount === null)) return null;
  return { date, narration, debit, credit, amount, drcr };
}

// ── Values ───────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function realDate(y: number, m: number, d: number): { day: number; month: number; year: number } | null {
  if (y < 100) y += 2000;
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate()) return null;
  return { day: d, month: m, year: y };
}

/** Indian statements are day-first; ISO is the only year-first form seen. */
export function readDate(raw: string): { day: number; month: number; year: number } | null {
  const s = raw.trim().replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm|z)?$/i, "");
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return realDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) return realDate(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/., ]+(\d{2}|\d{4})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase().slice(0, m[2].length > 3 && m[2].toLowerCase().startsWith("sept") ? 4 : 3)];
    return mon ? realDate(+m[3], mon, +m[1]) : null;
  }
  return null;
}

/** A positive amount, or the sign it carried: "1,234.50", "(500.00)", "-500", "500.00 Dr". */
export function readAmount(raw: string): { value: number; negative: boolean; mark: "dr" | "cr" | null } | null {
  let s = raw.trim();
  if (!s || s === "-" || s === "—") return null;
  let mark: "dr" | "cr" | null = null;
  const tail = s.match(/\s*\b(dr|cr)\.?$/i);
  if (tail) {
    mark = tail[1].toLowerCase() as "dr" | "cr";
    s = s.slice(0, tail.index).trim();
  }
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/^(inr|rs\.?|₹)\s*/i, "").replace(/\s*(inr)$/i, "");
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) s = s.slice(1).trim();
  s = s.replace(/^(inr|rs\.?|₹)\s*/i, "");
  if (!/^(\d+|\d{1,3}(,\d{2,3})+)(\.\d{1,2})?$/.test(s)) return null;
  const n = Number.parseFloat(s.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return { value: fromMinor(toMinor(n)), negative, mark };
}

const CREDIT_WORDS = /\b(salary|sal cr|refund|reversal|reversed|cashback|interest (paid|credit)|int\.? ?pd|dividend|by transfer|neft cr|imps cr|upi cr)\b/i;

// ── Reading the file ─────────────────────────────────────────────

/**
 * A forgiving tokenizer. Bank exports are not careful CSV: a stray quote in
 * a description ("5\" TV"), tab-separated "CSV", a trailing comma on every
 * row. Quoted fields are honoured; a quote anywhere else is just a character.
 */
export function tokenizeLoose(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const head = src.slice(0, 4000);
  const delim = (head.match(/\t/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.trim() === "") {
      quoted = true;
      field = "";
    } else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
    if (rows.length > MAX_ROWS * 2) break;
  }
  row.push(field);
  rows.push(row);
  // Excel's ="123" guard around numbers.
  return rows
    .map((r) => r.map((f) => f.replace(/^="(.*)"$/, "$1").trim()))
    .filter((r) => r.some((f) => f !== ""));
}

export function readStatement(text: string): StatementRead {
  if (/^\s*(%PDF|PK\u0003\u0004|\u00d0\u00cf)/.test(text.slice(0, 8))) {
    throw new StatementError("That is a PDF or Excel file. Download the statement as CSV — most banks offer it next to PDF.");
  }
  const rows = tokenizeLoose(text);
  let header = -1;
  let cols: Columns | null = null;
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN); i++) {
    cols = mapColumns(rows[i]);
    if (cols) {
      header = i;
      break;
    }
  }
  if (!cols || header < 0) {
    throw new StatementError("Could not find the columns for date, description and amount. Is this the transactions file?");
  }

  // In a single signed column, the presence of minus signs means plus is
  // money coming in.
  const signed =
    cols.amount !== null &&
    cols.drcr === null &&
    rows.slice(header + 1).some((r) => readAmount(r[cols!.amount!] ?? "")?.negative);

  const lines: StatementLine[] = [];
  let credits = 0;
  let unreadable = 0;
  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    const date = readDate(r[cols.date] ?? "");
    if (!date) {
      // Totals, page footers and "closing balance" lines have no date.
      if (r.some((c) => c.trim())) unreadable++;
      continue;
    }
    const narration = (r[cols.narration] ?? "").replace(/\s+/g, " ").trim();

    let value: number | null = null;
    let isCredit = false;
    if (cols.debit !== null) {
      const d = readAmount(r[cols.debit] ?? "");
      const c = cols.credit !== null ? readAmount(r[cols.credit] ?? "") : null;
      if (d && d.value > 0) value = d.value;
      else if (c && c.value > 0) isCredit = true;
    } else if (cols.amount !== null) {
      const a = readAmount(r[cols.amount] ?? "");
      const mark = cols.drcr !== null ? (r[cols.drcr] ?? "").trim().toLowerCase() : "";
      if (a && a.value > 0) {
        if (/^(cr|credit|c)$/.test(mark) || a.mark === "cr") isCredit = true;
        else if (/^(dr|debit|d)$/.test(mark) || a.mark === "dr") value = a.value;
        else if (a.negative) value = a.value;
        else if (signed) isCredit = true;
        // An unsigned column with no marker: a card statement lists spends;
        // the money coming in is recognisable by what it says.
        else if (CREDIT_WORDS.test(narration)) isCredit = true;
        else value = a.value;
      }
    }
    if (isCredit) {
      credits++;
      continue;
    }
    if (value === null || value > MAX_AMOUNT) {
      unreadable++;
      continue;
    }
    lines.push({ line: i + 1, ...date, amount: value, narration });
    if (lines.length > MAX_ROWS) throw new StatementError(`That file has more than ${MAX_ROWS.toLocaleString()} spends. Export a shorter range.`);
  }
  return { lines, credits, unreadable };
}

// ── Naming and guessing ──────────────────────────────────────────

const NOISE = new Set([
  "upi", "dr", "cr", "p2m", "p2a", "pos", "ecom", "neft", "imps", "rtgs", "ach", "nach", "mmt", "inb", "ib", "to", "by",
  "payment", "paytm", "pay", "txn", "transfer", "trf", "ref", "debit", "card", "purchase", "online", "ltd", "limited",
  "pvt", "private", "india", "in", "the", "and", "via", "from", "sent", "using", "bil", "billpay", "bpay", "collect",
]);

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(" ")
    .map((w) => (w.length <= 2 && w !== "ai" ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

/** "UPI-SWIGGY LIMITED-swiggy.upi@axisbank-UTIB000…" → "Swiggy". */
export function merchantOf(narration: string): string {
  const n = narration.trim();
  if (/\b(atm|nwd|atw|cash wdl|cash withdrawal)\b/i.test(n)) return "Cash withdrawal";
  const parts = n
    .split(/[\/\-|*:]+|\s{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const p of parts) {
    // A UPI handle names the payee better than anything else in the line.
    const vpa = p.match(/^([a-z0-9._]+)@[a-z]+$/i);
    if (vpa) continue;
    const words = p
      .replace(/[^A-Za-z&' ]+/g, " ")
      .split(/\s+/)
      // Keep an initial ("Rahul S"); drop masked card digits ("XXXXXX").
      .filter((w) => (w.length > 1 || /^[A-Z]$/.test(w)) && !/^x{2,}$/i.test(w) && !NOISE.has(w.toLowerCase()));
    if (!words.some((w) => w.length > 1)) continue;
    // Bank codes and reference tokens are all capitals and consonants: skip.
    if (words.length === 1 && /^[A-Z]{4}\d*$/.test(words[0]) && !/[AEIOU]/.test(words[0])) continue;
    return titleCase(words.slice(0, 3).join(" ")).slice(0, 40);
  }
  const handle = n.match(/([a-z][a-z0-9._]{2,})@[a-z]+/i);
  if (handle) return titleCase(handle[1].replace(/[._\d]+/g, " ").trim() || handle[1]).slice(0, 40);
  return n.slice(0, 40) || "Unknown";
}

/** Keywords that make a category obvious. Category ids are the built-in ones. */
const RULES: [RegExp, string][] = [
  [/swiggy(?!.*instamart)|zomato|domino|mcdonald|\bkfc\b|starbucks|\bcafe\b|restaurant|eatclub|box8|faasos|chaayos|haldiram|burger king|pizza hut|subway|biryani|barbeque/i, "eat-out"],
  [/bigbasket|blinkit|grofers|zepto|dmart|d mart|instamart|jiomart|more retail|reliance fresh|reliance smart|nature'?s basket|milkbasket|country delight|licious|spencer|supermarket|kirana/i, "groceries"],
  [/\buber\b|\bola\b|olacabs|rapido|metro|irctc|redbus|fastag|petrol|\bfuel\b|hpcl|bpcl|iocl|indian oil|shell|indigo|air india|vistara|akasa|makemytrip|goibibo|cleartrip|yulu/i, "transport"],
  [/amazon(?!.*prime)|flipkart|myntra|\bajio\b|nykaa|meesho|tata ?cliq|croma|decathlon|\bikea\b|lenskart|reliance digital|snitch|\bh&m\b|zara|uniqlo/i, "shopping"],
  [/netflix|spotify|hotstar|prime video|amazon prime|youtube|apple\.com|apple services|itunes|google play|sonyliv|zee5|jiocinema|audible|chatgpt|openai/i, "subscriptions"],
  [/airtel|\bjio\b|act fibernet|hathway|bsnl|vodafone|\bvi\b|broadband|recharge|tata play|excitel/i, "internet"],
  [/credit card|cc payment|card payment|\bcred\b|cardpay|bbps.*card/i, "credit-card"],
  [/\bsip\b|mutual fund|groww|zerodha|kuvera|\bnps\b|paytm money|bse star|icclzerodha|camsonline|kfintech|indmoney|smallcase/i, "sip-nps"],
];

/** Words in a custom category's name that, seen in a narration, place it there. */
function customRules(categories: readonly CategoryMeta[]): [RegExp, string][] {
  const out: [RegExp, string][] = [];
  for (const c of categories) {
    const words = c.label
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 4);
    for (const w of words) out.push([new RegExp(`\\b${w}`, "i"), c.id]);
  }
  return out;
}

const HEALTH = /pharm|apollo|medplus|netmeds|1mg|pharmeasy|hospital|clinic|diagnostic|\blab\b|practo|dental/i;
const PERSON = /\bp2a\b|upi.*@(ok|ybl|ibl|axl|paytm|apl)\b/i;

export type Guess =
  | { kind: "sure"; category: string }
  /** A hint, not a category the person has: shown as "HEALTH?" */
  | { kind: "maybe"; category: string; hint: string }
  /** Paid to a person: only they know what it was for. */
  | { kind: "person" }
  | { kind: "none" };

export function guessCategory(narration: string, categories: readonly CategoryMeta[]): Guess {
  const ids = new Set(categories.map((c) => c.id));
  for (const [re, id] of customRules(categories.filter((c) => !RULES.some(([, r]) => r === c.id)))) {
    if (re.test(narration)) return { kind: "sure", category: id };
  }
  for (const [re, id] of RULES) {
    if (re.test(narration) && ids.has(id)) return { kind: "sure", category: id };
  }
  if (HEALTH.test(narration)) {
    const health = categories.find((c) => /health|medic|pharm|doctor/i.test(c.label));
    return health ? { kind: "sure", category: health.id } : { kind: "maybe", category: fallbackCategory([...ids]), hint: "HEALTH?" };
  }
  if (PERSON.test(narration)) return { kind: "person" };
  return { kind: "none" };
}

// ── Already logged ───────────────────────────────────────────────

const dayNumber = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000);

/**
 * The entry this line most likely already is: the same amount (to the rupee)
 * within a day either side. People log the day they remember, and banks post
 * a card spend a day late, so an exact date would miss most of them. Each
 * existing entry can match one line only.
 */
export function matchExisting(
  lines: readonly StatementLine[],
  existing: readonly Pick<Expense, "id" | "day" | "month" | "year" | "amount" | "deletedAt">[],
): Map<number, string> {
  const pool = existing
    .filter((e) => !e.deletedAt)
    .map((e) => ({ id: e.id, at: dayNumber(e.year, e.month, e.day), amount: e.amount }));
  const used = new Set<string>();
  const out = new Map<number, string>();
  for (const l of lines) {
    const at = dayNumber(l.year, l.month, l.day);
    let best: { id: string; gap: number } | null = null;
    for (const e of pool) {
      if (used.has(e.id)) continue;
      if (Math.abs(subMoney(e.amount, l.amount)) >= 1) continue;
      const gap = Math.abs(e.at - at);
      if (gap <= 1 && (!best || gap < best.gap)) best = { id: e.id, gap };
    }
    if (best) {
      used.add(best.id);
      out.set(l.line, best.id);
    }
  }
  return out;
}

// ── The review list ──────────────────────────────────────────────

export interface ReviewRow {
  key: number;
  day: number;
  month: number;
  year: number;
  amount: number;
  merchant: string;
  narration: string;
  guess: Guess;
  /** Set when it matches an entry already logged; such rows start unticked. */
  alreadyId: string | null;
}

export function buildReview(
  read: StatementRead,
  existing: Parameters<typeof matchExisting>[1],
  categories: readonly CategoryMeta[],
): ReviewRow[] {
  const matches = matchExisting(read.lines, existing);
  return read.lines
    .map((l) => ({
      key: l.line,
      day: l.day,
      month: l.month,
      year: l.year,
      amount: l.amount,
      merchant: merchantOf(l.narration),
      narration: l.narration.slice(0, 255),
      guess: guessCategory(l.narration, categories),
      alreadyId: matches.get(l.line) ?? null,
    }))
    .sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day || a.key - b.key);
}
