/**
 * The VAPID "subject" identifies who is sending pushes. Push services read it
 * from the signed JWT's `sub` claim, and Apple's is strict: it must be a clean
 * `mailto:` or `https:` URL. A display-name address such as
 * `ExpenStream <noreply@x.app>` (the Resend format EMAIL_FROM uses) is accepted
 * by the web-push library but can be rejected by Apple, which drops iOS pushes
 * silently.
 *
 * Accepts VAPID_SUBJECT (the name the production checklist documents) or
 * VAPID_EMAIL (the name this code originally read), then EMAIL_FROM, and always
 * returns a bare `mailto:address` or an `https:` URL.
 */
export const DEFAULT_VAPID_SUBJECT = "mailto:noreply@expenstream.app";

export function resolveVapidSubject(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.VAPID_SUBJECT || env.VAPID_EMAIL || env.EMAIL_FROM || "").trim();
  if (!raw) return DEFAULT_VAPID_SUBJECT;
  if (/^https:\/\//i.test(raw)) return raw;

  const withoutScheme = raw.replace(/^mailto:/i, "").trim();
  // "Name <addr@host>" → "addr@host"
  const address = (withoutScheme.match(/<([^>]+)>/)?.[1] ?? withoutScheme).trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) return DEFAULT_VAPID_SUBJECT;
  return `mailto:${address}`;
}
