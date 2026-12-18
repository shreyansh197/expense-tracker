/**
 * Which past months roll-over should look at, newest first.
 * On 1 January the newest is December of the previous year.
 */
export interface RolloverMonth {
  /** "YYYY-MM", the key used in rolloverHistory and monthlyBudgets. */
  key: string;
  month: number;
  year: number;
}

export function rolloverMonthsToCompute(now: Date, count = 6): RolloverMonth[] {
  const nowMonth = now.getMonth() + 1;
  const nowYear = now.getFullYear();
  const out: RolloverMonth[] = [];
  for (let i = 1; i <= count; i++) {
    let month = nowMonth - i;
    let year = nowYear;
    while (month <= 0) { month += 12; year -= 1; }
    out.push({ key: `${year}-${String(month).padStart(2, "0")}`, month, year });
  }
  return out;
}
