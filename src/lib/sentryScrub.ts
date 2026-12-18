/**
 * Scrubbing for error reports. Pure functions, no Sentry import, so they run
 * the same on the client, server and edge and can be tested on their own.
 *
 * Nothing about a person's money or identity leaves the device: no amounts,
 * salary, notes, emails, tokens, request bodies, cookies, query strings, and
 * no console lines (the app logs settings changes there).
 */
const SECRET =
  /^(amount|expectedAmount|receivedAmount|salary|remark|notes?|email|phone|password|token|accessToken|refreshToken|wishlist|monthlyBudgets|name|data)$/i;

/** Drops the query string and the fragment: both can hold tokens. */
export const stripQuery = (u: string): string => u.split(/[?#]/)[0];

/** Drops secret-looking keys from plain objects, to a depth of 4. */
export function redact(v: unknown, depth = 0): unknown {
  if (v === null || typeof v !== "object") return v;
  if (depth >= 4) return "[truncated]";
  if (Array.isArray(v)) return v.map((x) => redact(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (SECRET.test(k)) continue;
    out[k] = redact(val, depth + 1);
  }
  return out;
}

type Crumb = { category?: string; message?: string; data?: Record<string, unknown> };

const MAX_MESSAGE = 200;
const CODE = /\bP\d{4}\b/g; // Prisma error codes (P2002) must survive digit masking
const EMAIL = /[^\s@'"`]+@[^\s@'"`]+\.[^\s@'"`]+/g;
const QUOTED = /'[^']*'|"[^"]*"|`[^`]*`/g;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

/**
 * Error messages can echo values (amounts, emails, notes). Keeps the shape of
 * the message and Prisma codes, drops what a person typed or earned:
 * truncated to 200 characters, emails and quoted text become [v], runs of 4+
 * digits (with commas and decimals) become [n].
 */
export function scrubMessage(m: string): string {
  let t = m.length > MAX_MESSAGE ? m.slice(0, MAX_MESSAGE) : m;
  const codes: string[] = [];
  t = t.replace(CODE, (c) => `\u0000${codes.push(c) - 1}\u0000`);
  t = t.replace(EMAIL, "[v]").replace(QUOTED, "[v]");
  // A quote left open by the truncation: drop the rest.
  t = t.replace(/['"`][^]*$/, "[v]");
  t = t.replace(NUMBER, (n) => (n.replace(/\D/g, "").length >= 4 ? "[n]" : n));
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}

/** Console breadcrumbs are dropped; URLs lose their query string. */
export function scrubBreadcrumb<B extends Crumb>(b: B): B | null {
  if (b.category === "console") return null;
  if (typeof b.message === "string") b.message = scrubMessage(b.message);
  if (b.data) {
    // Navigation breadcrumbs carry `from` and `to` instead of `url`.
    for (const k of ["url", "from", "to"]) {
      const v = b.data[k];
      if (typeof v === "string") b.data[k] = stripQuery(v);
    }
  }
  return b;
}

type Scrubbable = {
  user?: { id?: string | number } & Record<string, unknown>;
  request?: {
    data?: unknown;
    cookies?: unknown;
    url?: string;
    headers?: Record<string, unknown>;
  };
  extra?: unknown;
  message?: string;
  logentry?: { message?: string; params?: unknown };
  exception?: { values?: Array<{ type?: string; value?: string }> };
  breadcrumbs?: Crumb[];
  transaction?: string;
  spans?: Array<{ description?: string; data?: Record<string, unknown> }>;
};

export function scrubEvent<E extends Scrubbable>(e: E): E {
  if (e.user) e.user = e.user.id ? { id: e.user.id } : undefined;
  if (e.request) {
    delete e.request.data;
    delete e.request.cookies;
    if (e.request.headers) {
      for (const h of Object.keys(e.request.headers)) {
        if (/^(authorization|cookie|set-cookie)$/i.test(h)) delete e.request.headers[h];
      }
    }
    if (e.request.url) e.request.url = stripQuery(e.request.url);
  }
  if (e.extra) e.extra = redact(e.extra);
  if (typeof e.message === "string") e.message = scrubMessage(e.message);
  if (e.logentry) {
    if (typeof e.logentry.message === "string") e.logentry.message = scrubMessage(e.logentry.message);
    delete e.logentry.params; // the values the message was formatted from
  }
  if (Array.isArray(e.exception?.values)) {
    for (const v of e.exception!.values!) {
      if (typeof v.value === "string") v.value = scrubMessage(v.value);
    }
  }
  if (Array.isArray(e.breadcrumbs)) {
    e.breadcrumbs = e.breadcrumbs.map(scrubBreadcrumb).filter((b): b is Crumb => b !== null);
  }
  return e;
}

const SPAN_URL_KEYS = ["url", "http.url", "url.full", "http.target", "url.path"];

/**
 * Performance transactions: same scrubbing as errors, plus the transaction
 * name and the URLs on its spans (page loads on /auth/reset-password?token=…).
 */
export function scrubTransaction<E extends Scrubbable>(e: E): E {
  scrubEvent(e);
  if (typeof e.transaction === "string") e.transaction = stripQuery(e.transaction);
  if (Array.isArray(e.spans)) {
    for (const span of e.spans) {
      if (/^https?:\/\/|^\//.test(span.description?.split(" ").pop() ?? "")) {
        const parts = span.description!.split(" ");
        parts[parts.length - 1] = stripQuery(parts[parts.length - 1]);
        span.description = parts.join(" ");
      }
      if (span.data) {
        for (const k of SPAN_URL_KEYS) {
          const v = span.data[k];
          if (typeof v === "string") span.data[k] = stripQuery(v);
        }
        delete span.data["http.query"];
        delete span.data["url.query"];
      }
    }
  }
  return e;
}
