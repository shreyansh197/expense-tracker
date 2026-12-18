import { EXAMPLE, EXAMPLE_AFTER, EXAMPLE_DAYS_LEFT, EXAMPLE_FIXED, EXAMPLE_REST_AFTER, formatINR } from "@/lib/landing";

/**
 * The whole trick, on a dark band: what comes in each month, less EMI and SIP,
 * the share of December that is still ahead, over the days left.
 *
 * Server-rendered with the final figures. The first time the band scrolls
 * into view, GSAP (gl/fx.ts) counts each figure marked data-gl="count" up
 * from 0 (1.2 s, easing out), writing the text straight into the DOM, never
 * through React state. Under reduced motion, or with no script, the figures
 * simply stand.
 * Tabular digits in a box sized for the final figure, so counting never moves
 * anything around it. The figures are the app's own sums for the example
 * (src/lib/landing.ts): (55,000 - 17,000) x 20/31 = 24,516, over 20 days = 1,225.
 */

const SUM: { pre: string; value: number; format: "inr" | "plain"; cap: string; minus?: boolean; result?: boolean }[] = [
  { pre: "₹", value: EXAMPLE.income, format: "inr", cap: "comes in each month" },
  { pre: "− ₹", value: EXAMPLE_FIXED, format: "inr", cap: "EMI and SIP, taken off first", minus: true },
  { pre: "₹", value: Math.round(EXAMPLE_REST_AFTER), format: "inr", cap: `your share of ${EXAMPLE.month} from today: ${EXAMPLE.daysInMonth - EXAMPLE.today + 1} of ${EXAMPLE.daysInMonth} days` },
  { pre: "÷ ", value: EXAMPLE_DAYS_LEFT, format: "plain", cap: "days left" },
  { pre: "= ₹", value: EXAMPLE_AFTER, format: "inr", cap: "you can spend today", result: true },
];

export function Trick() {
  return (
    <div className="es-site-bandwrap">
      <section className="es-site-band" aria-labelledby="trick-title">
        <h2 id="trick-title" className="es-site-m es-site-label es-site-band-label">
          THE WHOLE TRICK
        </h2>
        <ol className="es-site-sum">
          {SUM.map((s) => {
            const text = s.format === "inr" ? formatINR(s.value) : String(s.value);
            return (
              <li key={s.cap} className={s.result ? "es-site-sum-result" : s.minus ? "es-site-sum-minus" : undefined}>
                <span className="es-site-d es-site-tn es-site-sum-fig">
                  {s.pre}
                  <span className="es-site-count" data-gl="count" data-count={s.value} data-format={s.format} style={{ minWidth: `${text.length}ch` }}>
                    {text}
                  </span>
                </span>
                <span className="es-site-sum-cap">{s.cap}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
