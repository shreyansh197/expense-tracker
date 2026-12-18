/**
 * The public landing page, and which host shows it.
 *
 * The app lives at NEXT_PUBLIC_APP_URL (for example https://app.example.com).
 * The bare domain shows a plain page that says what the app is and links to
 * it. Both are the same deployment: src/proxy.ts rewrites "/" to the landing
 * route, LANDING_PATH, only when the request's host is one of the hosts in
 * NEXT_PUBLIC_LANDING_HOST.
 *
 *   NEXT_PUBLIC_LANDING_HOST  the bare domain, e.g. "example.com", or a comma
 *                             list ("example.com,www.example.com"). The first
 *                             one is the canonical address of the page.
 *                             Unset: no host is rewritten and every route
 *                             behaves exactly as before.
 *   NEXT_PUBLIC_APP_URL       where "Open the app" goes and what the install
 *                             section prints. Unset: PLACEHOLDER_APP_URL, and
 *                             the install section says so.
 *
 * The landing page is always reachable at LANDING_PATH, on any host, for review.
 * Values are read at build time (NEXT_PUBLIC_), so redeploy after changing them.
 */

/** The route that renders the landing page. */
export const LANDING_PATH = "/site";

/**
 * Request header the proxy sets on landing requests, so the root layout can
 * leave out the app's providers. The proxy always overwrites it, so a client
 * cannot choose it.
 */
export const SURFACE_HEADER = "x-es-surface";
export const LANDING_SURFACE = "site";

/** "HTTPS://Example.com:443/x" → "example.com". */
export function normaliseHost(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
}

/** The configured landing hosts; empty when NEXT_PUBLIC_LANDING_HOST is unset. */
export function landingHosts(raw: string | undefined = process.env.NEXT_PUBLIC_LANDING_HOST): string[] {
  return (raw ?? "")
    .split(",")
    .map(normaliseHost)
    .filter(Boolean);
}

/** NEXT_PUBLIC_APP_URL without a trailing slash, or "" when unset. */
export function appUrl(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  return (raw ?? "").trim().replace(/\/+$/, "");
}

/** A link into the app: absolute when the app's address is known, else same-site. */
export function appHref(path = "/", base: string = appUrl()): string {
  if (!base) return path;
  return path === "/" ? `${base}/` : `${base}${path}`;
}

/** What "Open the app" points at until NEXT_PUBLIC_APP_URL is set. */
export const PLACEHOLDER_APP_URL = "https://app.expenstream.example";

/** The app's address for the page's primary buttons: the env value, else the placeholder. */
export function appBase(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  return appUrl(raw) || PLACEHOLDER_APP_URL;
}

/** True while the placeholder address is what the page is using. */
export function usingPlaceholderApp(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): boolean {
  return appUrl(raw) === "";
}

/** The host the install section prints ("app.example.com"). */
export function appHost(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  return normaliseHost(appBase(raw));
}

/** The pages served under LANDING_PATH (the page itself and nothing below it). */
export function isLandingPath(pathname: string): boolean {
  return pathname === LANDING_PATH || pathname.startsWith(`${LANDING_PATH}/`);
}

/**
 * Should this request for `pathname` on `host` show the landing page instead
 * of the app? Only "/" on a configured landing host, and never when the app's
 * own address is that same host (that would hide the app behind its own
 * landing page).
 */
export function shouldRewriteToLanding(
  host: string | null | undefined,
  pathname: string,
  hostsRaw: string | undefined = process.env.NEXT_PUBLIC_LANDING_HOST,
  appRaw: string | undefined = process.env.NEXT_PUBLIC_APP_URL,
): boolean {
  if (pathname !== "/" || !host) return false;
  const hosts = landingHosts(hostsRaw);
  if (hosts.length === 0) return false;
  const h = normaliseHost(host);
  if (!hosts.includes(h)) return false;
  const app = appUrl(appRaw);
  if (app && normaliseHost(app) === h) return false;
  return true;
}

/** Where search engines should file the landing page. */
export function landingCanonical(
  hostsRaw: string | undefined = process.env.NEXT_PUBLIC_LANDING_HOST,
  appRaw: string | undefined = process.env.NEXT_PUBLIC_APP_URL,
): string {
  const [host] = landingHosts(hostsRaw);
  if (host) return `https://${host}/`;
  const base = appUrl(appRaw) || "http://localhost:3000";
  return `${base}${LANDING_PATH}`;
}

/* ── the hero's "Try it" card ─────────────────────────────────── */

/**
 * The one example every figure on the page comes from: 12 December, day 12 of
 * 31, and the app's own sums for it (src/lib/onboarding.ts `startShare`; a
 * contract test holds the two together). Like the app, the days left count
 * today (31 - 12 + 1 = 20). The days before today are taken to have
 * used an even share of everyday spending, so what is left of the month is
 * what comes in less that guess, and the fixed costs come off it:
 *
 *   55,000 less EMI 12,000 and SIP 5,000 is 38,000 for everyday spending;
 *   the 11 days before today used 38,000 x 11/31 = 13,483.87 of it;
 *   the rest of December is 24,516.13 of it, over 20 days: 1,225 a day.
 */
export const EXAMPLE = {
  month: "December",
  today: 12,
  daysInMonth: 31,
  income: 55000,
  emi: 12000,
  emiDay: 20,
  sip: 5000,
  sipDay: 25,
  lunch: 240,
  auto: 90,
} as const;

/** The days left in the example month, today included. */
export const EXAMPLE_DAYS_LEFT: number = EXAMPLE.daysInMonth - EXAMPLE.today + 1;
/** EMI plus SIP: the fixed costs this month. */
export const EXAMPLE_FIXED: number = EXAMPLE.emi + EXAMPLE.sip;
/** What comes in less the fixed costs: the money for everyday spending, all month. */
export const EXAMPLE_NET: number = EXAMPLE.income - EXAMPLE_FIXED;

/** Rounded to the paisa, as the app's money helpers round. */
const paisa = (n: number) => Math.round(n * 100) / 100;

/**
 * The even-share maths, as the app does it for the month someone starts in:
 * the days before today used `max(0, income - fixed)` x (today - 1) / days in
 * the month; the rest of the month is income less that; a day is the rest
 * less the fixed costs, over the days left (today included), floored.
 */
export function startFigures(
  income: number,
  fixed: number,
  on: { today: number; daysInMonth: number } = EXAMPLE,
): { usedBefore: number; rest: number; free: number; perDay: number } {
  const days = on.daysInMonth - on.today + 1;
  if (!Number.isFinite(income) || !Number.isFinite(fixed) || income <= 0 || days <= 0) return { usedBefore: 0, rest: 0, free: 0, perDay: 0 };
  const usedBefore = paisa(Math.max(0, paisa(income - fixed)) * ((on.today - 1) / on.daysInMonth));
  const rest = paisa(income - usedBefore);
  const free = paisa(rest - fixed);
  return { usedBefore, rest, free, perDay: Math.floor(free / days) };
}

/** The sliders' ranges and starting values, and the days the sum is shared over. */
export const TRY = {
  income: { min: 20000, max: 200000, step: 1000, start: EXAMPLE.income },
  fixed: { min: 0, max: 100000, step: 500, start: EXAMPLE_FIXED },
  days: EXAMPLE_DAYS_LEFT,
} as const;

/** What the card shows: a day's number from what comes in and the fixed costs, floored like the app; never below 0. */
export function dailyFigure(income: number, fixed: number): number {
  return Math.max(0, startFigures(income, fixed).perDay);
}

/** What the days before today are taken to have used, before any fixed costs: 55,000 x 11/31 (19,516.13). */
export const EXAMPLE_USED_BEFORE: number = startFigures(EXAMPLE.income, 0).usedBefore;
/** The rest of December before fixed costs (35,483.87). */
export const EXAMPLE_REST: number = startFigures(EXAMPLE.income, 0).rest;
/** The number before EMI and SIP are taken off: 35,483.87 / 20, floored (1,774). */
export const EXAMPLE_BEFORE: number = dailyFigure(EXAMPLE.income, 0);
/** The rest of December once they are: 24,516.13 (38,000 x 20/31). */
export const EXAMPLE_REST_AFTER: number = startFigures(EXAMPLE.income, EXAMPLE_FIXED).free;
/** The number once they are: 24,516.13 / 20, floored (1,225). */
export const EXAMPLE_AFTER: number = dailyFigure(EXAMPLE.income, EXAMPLE_FIXED);

/**
 * Indian digit grouping (1,00,000), done by hand so the server and the
 * browser always print the same thing, whatever ICU data either has.
 */
export function formatINR(n: number): string {
  const whole = Math.trunc(Math.abs(n));
  const sign = n < 0 && whole > 0 ? "-" : "";
  const s = String(whole);
  if (s.length <= 3) return sign + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${sign}${rest},${last3}`;
}
