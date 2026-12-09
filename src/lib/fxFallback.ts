/**
 * Currency conversion that needs nothing but numbers — no Dexie, no fetch —
 * so the server (push cron) and the client share one implementation.
 * `exchangeRates.ts` re-exports both for existing callers.
 */

import { mulMoney } from "@/lib/money";

export function getFallbackRates(base: string): Record<string, number> {
  // Approximate rates as of April 2026 — last-resort only when all APIs fail
  const table: Record<string, Record<string, number>> = {
    INR: { INR: 1, USD: 0.0107, EUR: 0.0092, GBP: 0.008 },
    USD: { INR: 93.43, USD: 1, EUR: 0.862, GBP: 0.751 },
    EUR: { INR: 108.4, USD: 1.16, EUR: 1, GBP: 0.871 },
    GBP: { INR: 124.5, USD: 1.33, EUR: 1.148, GBP: 1 },
  };
  return table[base] ?? { [base]: 1 };
}

export function convert(
  amount: number,
  from: string,
  to: string,
  rates: Record<string, number>,
): number {
  if (from === to) return amount;
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!fromRate || !toRate) return amount; // unknown currency — return as-is
  // Decimal-safe: scale by the unitless ratio in integer minor units, rounding
  // once to the nearest minor unit (identical to the previous float rounding).
  return mulMoney(amount, toRate / fromRate);
}
