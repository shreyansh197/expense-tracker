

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

