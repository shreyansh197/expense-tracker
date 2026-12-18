/**
 * What one entry can hold. These mirror the server's schema in validators.ts
 * (which imports them): an entry the form lets through must be one the server
 * will accept, or it stays on one device and shows up in the dead-letter banner.
 */
export const MAX_ENTRY_AMOUNT = 10_000_000;
export const MAX_REMARK_LENGTH = 255;

export function entryProblem(e: {
  amount?: number;
  remark?: string | null;
  day?: number;
  month?: number;
  year?: number;
}): string | null {
  if (e.amount !== undefined && (!Number.isFinite(e.amount) || e.amount < 0.01)) return "Enter an amount.";
  if (e.amount !== undefined && e.amount > MAX_ENTRY_AMOUNT) return "That is more than one entry can hold.";
  if (e.remark && e.remark.length > MAX_REMARK_LENGTH) return `Keep the note under ${MAX_REMARK_LENGTH} characters.`;
  if (e.day !== undefined && e.month !== undefined && e.year !== undefined && e.day > new Date(e.year, e.month, 0).getDate()) {
    return "That day is not in that month.";
  }
  return null;
}
