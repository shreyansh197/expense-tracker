export const EXPENSE_PAGE_SIZE = 1000;
export const LEDGER_PAGE_SIZE = 200;
export const PAYMENT_PAGE_SIZE = 500;

/**
 * Compute the pull cursor for a page of changes.
 *
 * Every table is read independently and capped at its page size, so the cursor
 * must never advance past the last row of a capped table — otherwise the rows
 * cut off by the cap are skipped forever. When a table is capped, resume one
 * millisecond before its last row so rows sharing that timestamp are re-sent
 * (merging is idempotent); a page made entirely of one timestamp resumes at
 * that timestamp so the cursor always makes progress.
 */
export function computeCursor(
  since: Date,
  tables: { rows: { updatedAt: Date }[]; pageSize: number }[],
): { cursor: string; hasMore: boolean } {
  let newest = since.getTime();
  let resumeLimit = Infinity;
  for (const { rows, pageSize } of tables) {
    if (rows.length === 0) continue;
    const first = rows[0].updatedAt.getTime();
    const last = rows[rows.length - 1].updatedAt.getTime();
    newest = Math.max(newest, last);
    if (rows.length >= pageSize) {
      resumeLimit = Math.min(resumeLimit, first < last ? last - 1 : last);
    }
  }
  const hasMore = resumeLimit !== Infinity;
  return {
    cursor: new Date(hasMore ? Math.max(resumeLimit, since.getTime()) : newest).toISOString(),
    hasMore,
  };
}
