/**
 * The app's mark, as on its icon (public/icons/icon.svg): the month as a
 * ring — dotted for the days to come, solid for the days gone, a dot for
 * today. Same geometry as src/components/paper/MonthRing.tsx (100-unit box,
 * r 38, stroke 10, dot r 11) fixed at about two-thirds of the month, as in
 * the approved design. Not imported from there: that module is the app's,
 * and this page loads no app code.
 *
 * `ink` draws the ring; `ground` is the colour behind it, which the dot's
 * outline cuts back into so the dot stands off the ring.
 */
export function Mark({ size, ink = "var(--s-ink)", ground = "var(--s-paper)" }: { size: number; ink?: string; ground?: string }) {
  return (
    <svg
      className="es-site-mark"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="ExpenStream mark"
      focusable="false"
    >
      <path
        d="M15.62 66.18 A38 38 0 0 1 50 12"
        fill="none"
        stroke={ink}
        strokeWidth={5.5}
        strokeLinecap="round"
        strokeDasharray="0.01 19"
      />
      <path d="M50 12 A38 38 0 1 1 15.62 66.18" fill="none" stroke={ink} strokeWidth={10} strokeLinecap="round" />
      <circle cx={15.62} cy={66.18} r={11} fill={ink} stroke={ground} strokeWidth={6} />
    </svg>
  );
}

/**
 * The real app icon (public/icons/icon.svg), drawn inline so it costs no
 * request: the dark rounded tile with the mark in it, exactly as the home
 * screen shows it. Its own colours, not the page palette.
 */
export function AppIcon({ size }: { size: number }) {
  return (
    <svg
      className="es-site-icon"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="ExpenStream app icon"
      focusable="false"
    >
      <rect width="100" height="100" rx="22.4" fill="#16150f" />
      <path
        d="M26.47 61.07 A26 26 0 0 1 50.00 24.00"
        fill="none"
        stroke="#f8f6f1"
        strokeWidth="4.13"
        strokeLinecap="round"
        strokeDasharray="0.01 14.25"
      />
      <path d="M50.00 24.00 A26 26 0 1 1 26.47 61.07" fill="none" stroke="#f8f6f1" strokeWidth="7.5" strokeLinecap="round" />
      <circle cx="26.47" cy="61.07" r="8" fill="#f8f6f1" stroke="#16150f" strokeWidth="4.50" />
    </svg>
  );
}
