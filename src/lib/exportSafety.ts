/** Escape a value for safe interpolation into HTML text or a quoted attribute. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Neutralise spreadsheet formula injection in an exported text cell.
 * Excel / Sheets / LibreOffice evaluate cells beginning with = + - @ (or a
 * leading tab / carriage return), so such text is prefixed with an apostrophe.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Build one RFC 4180 CSV text field, defusing formulas and escaping quotes. */
export function csvTextField(value: string): string {
  return `"${neutralizeFormula(value).replace(/"/g, '""')}"`;
}

export async function createExpenseSpreadsheet(
  expenses: Pick<Expense, "year" | "month" | "day" | "category" | "amount" | "currency" | "remark" | "isRecurring">[],
  categoryLabel: (category: string) => string,
  defaultCurrency: string,
  sheet: string,
): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const rows = expenses.map((expense) => [
    `${expense.year}-${String(expense.month).padStart(2, "0")}-${String(expense.day).padStart(2, "0")}`,
    categoryLabel(expense.category),
    expense.amount,
    expense.currency || defaultCurrency,
    expense.remark || "",
    expense.isRecurring ? "Yes" : "No",
  ]);
  return writeXlsxFile([
    ["Date", "Category", "Amount", "Currency", "Remark", "Recurring"],
    ...rows,
  ], { sheet }).toBlob();
}
import type { Expense } from "@/types";

