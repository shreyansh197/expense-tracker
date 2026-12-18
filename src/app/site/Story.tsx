import { EXAMPLE, EXAMPLE_AFTER, EXAMPLE_BEFORE, EXAMPLE_FIXED, formatINR } from "@/lib/landing";

/**
 * "How it works": a phone that stays put on the left while three tall steps
 * scroll past on the right.
 *
 * The markup is the finished still: the HTML phone on its last screen,
 * Today, and all three steps at full strength. That is what no script, no
 * WebGL and reduced motion get. With WebGL and motion allowed, a 3D phone
 * (gl/phoneScene.ts) takes this phone's place. It draws its screens from
 * this markup's own words, and GSAP ScrollTrigger (gl/fx.ts) scrubs it
 * through storyFrame(): the phone straightens, the three screens slide across
 * at progress 0.33 and 0.66, the typed figure fills in, the rows arrive and
 * the number settles from 1,774 to 1,225. Wider than 900px, the step in view
 * stays at full strength and the other two dim to .55.
 * Figures are the app's own sums for the example, the same as the band above
 * (src/lib/landing.ts): 55,000 coming in, 1,774 a day before EMI and SIP,
 * 1,225 after.
 */

const STEPS = [
  { title: "Say what comes in", body: "One figure for a usual month. Rough is fine, and you can change it later." },
  {
    title: "Add EMI, SIP and rent",
    body: "They come off your number. Ones already paid this month are logged on their day, so nothing is counted twice.",
  },
  { title: "Spend by the day", body: "Watch the number settle. Log a spend in a few taps; it is shared over the days left." },
];

export function Story() {
  return (
    <section id="how" className="es-site-how" aria-labelledby="how-title">
      <div className="es-site-wrap">
        <h2 id="how-title" className="es-site-m es-site-label">
          HOW IT WORKS · SCROLL
        </h2>
        <div className="es-site-how-grid">
          <div className="es-site-how-col">
            <div className="es-site-stk">
              <div className="es-site-persp">
                <div className="es-site-sphone" data-tilt="" aria-hidden="true">
                  <div className="es-site-sscreen">
                    <div className="es-site-strip" data-strip="">
                      <div className="es-site-pane es-site-pane-1">
                        <div className="es-site-m es-site-scr-kicker">
                          {EXAMPLE.month.toUpperCase()} · DAY {EXAMPLE.today} OF {EXAMPLE.daysInMonth}
                        </div>
                        <div className="es-site-d es-site-pane-q">How much comes in each month?</div>
                        <div className="es-site-field es-site-tn">
                          ₹{" "}
                          <span className="es-site-typed" data-typed="">
                            55,000
                          </span>
                          <span className="es-site-caret" data-caret="" />
                        </div>
                        <div className="es-site-m es-site-pane-work">
                          ₹{formatINR(EXAMPLE_BEFORE)} A DAY · REST OF {EXAMPLE.month.toUpperCase()}
                        </div>
                        <div className="es-site-pane-btn">
                          Show my number
                          <span className="es-site-tap" data-tap1="" />
                        </div>
                      </div>
                      <div className="es-site-pane es-site-pane-2">
                        <div className="es-site-m es-site-scr-kicker">EMI, SIP AND RENT</div>
                        <div className="es-site-d es-site-pane-q">What goes out whatever happens?</div>
                        <div className="es-site-prow" data-row="1">
                          <span>
                            Home loan EMI
                            <small>Monthly, on the {EXAMPLE.emiDay}th</small>
                          </span>
                          <span className="es-site-m">{formatINR(EXAMPLE.emi)}</span>
                        </div>
                        <div className="es-site-prow" data-row="2">
                          <span>
                            Index fund SIP
                            <small>Monthly, on the {EXAMPLE.sipDay}th</small>
                          </span>
                          <span className="es-site-m">{formatINR(EXAMPLE.sip)}</span>
                        </div>
                        <div className="es-site-prow es-site-prow-total" data-row="3">
                          <span>Fixed costs</span>
                          <span className="es-site-m">{formatINR(EXAMPLE_FIXED)}</span>
                        </div>
                      </div>
                      <div className="es-site-pane es-site-pane-3">
                        <div className="es-site-m es-site-scr-kicker">
                          TODAY · {EXAMPLE.today} {EXAMPLE.month.toUpperCase()}
                        </div>
                        <div className="es-site-ringbox">
                          <svg viewBox="0 0 100 100" width="200" height="200" focusable="false">
                            <path
                              d="M15.62 66.18 A38 38 0 0 1 50.00 12.00"
                              fill="none"
                              stroke="var(--s-rule-strong)"
                              strokeWidth="5.5"
                              strokeLinecap="round"
                              strokeDasharray="0.01 8.1"
                            />
                            <path
                              d="M50.00 12.00 A38 38 0 1 1 15.62 66.18"
                              fill="none"
                              stroke="var(--s-ink)"
                              strokeWidth="10"
                              strokeLinecap="round"
                            />
                            <circle cx="15.62" cy="66.18" r="6.5" fill="var(--s-accent)" stroke="var(--s-paper)" strokeWidth="3" />
                          </svg>
                          <div className="es-site-ringtext">
                            <div className="es-site-d es-site-tn es-site-ringnum">
                              ₹<span data-num="">{formatINR(EXAMPLE_AFTER)}</span>
                            </div>
                            <div className="es-site-ringcap">a day, after EMI and SIP</div>
                          </div>
                        </div>
                        <div className="es-site-note" data-note="">
                          ₹{formatINR(EXAMPLE.emi)} EMI and ₹{formatINR(EXAMPLE.sip)} SIP come off first. The rest is your number.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <ol className="es-site-steps" data-steps="">
            {STEPS.map((s, i) => (
              <li key={s.title} className="es-site-step" data-step={i + 1}>
                <span className={`es-site-d es-site-step-n${i === 2 ? " es-site-step-n-on" : ""}`} aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="es-site-d es-site-step-title">{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
