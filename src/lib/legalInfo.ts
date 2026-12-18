/**
 * Who runs ExpenStream, for the privacy policy and terms.
 *
 * Set these three in Vercel (Production) before launch. Values are read at
 * build time, so redeploy after changing them.
 *   NEXT_PUBLIC_LEGAL_NAME     your full name, or your company's name
 *   NEXT_PUBLIC_LEGAL_CITY     the city whose courts should hear disputes
 *   NEXT_PUBLIC_CONTACT_EMAIL  a mailbox you read (privacy, legal and grievances)
 *
 * Without them the pages still read correctly, with generic wording.
 */
const clean = (v: string | undefined) => (v ?? "").trim();

export const LEGAL = {
  product: "ExpenStream",
  operator: clean(process.env.NEXT_PUBLIC_LEGAL_NAME) || "the individual developer who runs ExpenStream",
  city: clean(process.env.NEXT_PUBLIC_LEGAL_CITY),
  email: clean(process.env.NEXT_PUBLIC_CONTACT_EMAIL) || "privacy@expenstream.app",
  updated: "15 December 2026",
} as const;

/** "the courts at Pune, India" or, with no city set, "the courts in India". */
export function courtsPhrase(): string {
  return LEGAL.city ? `the courts at ${LEGAL.city}, India` : "the courts in India";
}
