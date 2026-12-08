/**
 * The ticket — the paper system's tappable chip.
 *
 * Bitten out at both edges the way a torn stub is, which echoes the
 * perforated receipt and is the one silhouette in the app you could not
 * mistake for a default rounded rectangle. Home uses it to log a category;
 * Month uses it to filter by one.
 */

export interface TicketTier {
  h: number;
  pad: number;
  font: number;
  lift: number;
  radius: number;
  bite: number;
}

/*
  Sizes stay close together on purpose. A first pass made the top tier 58px
  and only one and a half tickets fitted on a 390px screen, which defeats a
  row meant to be scanned and tapped.
*/
export const TICKET_TIERS: readonly TicketTier[] = [
  { h: 52, pad: 18, font: 16, lift: 4, radius: 16, bite: 6 },
  { h: 46, pad: 16, font: 14.5, lift: 3, radius: 14, bite: 5.5 },
  { h: 40, pad: 14, font: 13.5, lift: 2, radius: 12, bite: 5 },
];

/** Tier by rank: the most-used category is biggest. */
export function ticketTier(rank: number): TicketTier {
  return TICKET_TIERS[rank === 0 ? 0 : rank <= 2 ? 1 : 2];
}

/** The small, uniform tier — for filters, where rank carries no meaning. */
export const TICKET_SMALL: TicketTier = TICKET_TIERS[2];

/**
 * The torn-stub silhouette: a semicircle taken out of each side at the
 * midline. Masking is the only way to cut a hole in a background, and a
 * browser that ignores it simply leaves a rounded rectangle.
 *
 * Note a mask also clips `box-shadow` and `drop-shadow` away, so the lift
 * has to be drawn as a second, offset copy of the ticket behind it.
 */
export function ticketStub(bite: number) {
  const cut = `radial-gradient(circle at 0 50%, transparent ${bite}px, #000 ${bite + 0.5}px), radial-gradient(circle at 100% 50%, transparent ${bite}px, #000 ${bite + 0.5}px)`;
  return {
    WebkitMaskImage: cut,
    maskImage: cut,
    WebkitMaskComposite: "source-in",
    maskComposite: "intersect",
  } as const;
}
