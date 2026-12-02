import { createHash, timingSafeEqual } from "crypto";

/** Constant-time string comparison (hashing first makes the lengths equal). */
export function safeEqual(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Returns true when the request carries the shared CRON_SECRET in the
 * `Authorization: Bearer` or `X-Cron-Secret` header. The secret is deliberately
 * NOT accepted as a query parameter: URLs end up in access logs and referrers.
 */
export function hasValidCronSecret(headers: Headers): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  const authorization = headers.get("authorization");
  const bearer = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  const supplied = bearer || headers.get("x-cron-secret");
  return !!supplied && safeEqual(supplied, expected);
}
