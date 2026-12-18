/**
 * The landing page's sections between the hero and the install steps, as in
 * the approved design. Server components, no state. The data-gl attributes
 * mark what the GSAP effects (gl/fx.ts) may move: receipts that print,
 * ink accents, the verdict stamps and the figures that count up. Without
 * script or with reduced motion everything is simply there, in its final
 * state. Every figure is an example and the copy says so where it matters.
 *
 *   - the problem receipt, "what you get", the month receipt, a day with it;
 *   - the Should I? cards use the app's three verdict words (GO AHEAD,
 *     NOT YET, NO ROOM; verdictWords() in src/lib/wishlist.ts);
 *   - "what it keeps" / "never touches" follow src/app/privacy/page.tsx,
 *     sections 2 and 3.
 */

import { EXAMPLE, EXAMPLE_AFTER, EXAMPLE_DAYS_LEFT, EXAMPLE_FIXED, EXAMPLE_NET, EXAMPLE_REST_AFTER, formatINR } from "@/lib/landing";

/* ── the problem ──────────────────────────────────────────────── */

const PROBLEM_ROWS: [string, string][] = [
  ["Comes in each month", formatINR(EXAMPLE.income)],
  [`Home loan EMI · ${EXAMPLE.emiDay}th`, `- ${formatINR(EXAMPLE.emi)}`],
  [`Index fund SIP · ${EXAMPLE.sipDay}th`, `- ${formatINR(EXAMPLE.sip)}`],
  ["Left for everyday spending", formatINR(EXAMPLE_NET)],
  [`${EXAMPLE.month}'s share from today`, formatINR(Math.round(EXAMPLE_REST_AFTER))],
  ["Days to go", String(EXAMPLE_DAYS_LEFT)],
];

export function Problem() {
  return (
    <section id="problem" className="es-site-problem" aria-labelledby="problem-title">
      <div className="es-site-wrap es-site-problem-in">
        <div className="es-site-problem-copy">
          <p className="es-site-m es-site-label">THE PROBLEM</p>
          <h2 id="problem-title" className="es-site-d es-site-h2 es-site-h2-xl">
            Your balance is a number. It is{" "}
            <span data-gl="ink" data-ink="underline">
              not an answer
            </span>
            .
          </h2>
          <p className="es-site-lead">
            Your bank shows what is left today. It does not know the EMI due on the 20th or the SIP on the 25th. So every
            purchase becomes mental maths, and the month ends in a guess.
          </p>
          <p className="es-site-lead es-site-lead-ink">
            <b>ExpenStream does that maths for you</b> and gives you a single figure for today. Spend under it and the month
            works out.
          </p>
        </div>
        <div className="es-site-slip" data-gl="receipt">
          <div className="es-site-m es-site-slip-head">EXAMPLE · THE 12TH OF DECEMBER</div>
          {PROBLEM_ROWS.map(([k, v]) => (
            <div key={k} className="es-site-slip-row es-site-m">
              <span>{k}</span>
              <span data-gl="count">{v}</span>
            </div>
          ))}
          <div className="es-site-slip-ask es-site-m">So, can you spend ₹{formatINR(EXAMPLE_AFTER)} today?</div>
          <div className="es-site-d es-site-slip-answer">Your bank app cannot tell you.</div>
        </div>
      </div>
    </section>
  );
}

/* ── the example strip under the hero ─────────────────────────── */

const STRIP_ROWS: [string, string][] = [
  ["Comes in each month", `₹ ${formatINR(EXAMPLE.income)}`],
  ["EMI and SIP", `- ₹ ${formatINR(EXAMPLE_FIXED)}`],
  [`${EXAMPLE.month}'s share from today`, `₹ ${formatINR(Math.round(EXAMPLE_REST_AFTER))}`],
  [`A day, over ${EXAMPLE_DAYS_LEFT} days`, `₹ ${formatINR(EXAMPLE_AFTER)}`],
];

/** A small receipt under the hero. Static HTML; with motion allowed and below the fold, it prints and its figures count up (gl/fx.ts). */
export function HeroStrip() {
  return (
    <section className="es-site-wrap es-site-strip-wrap" aria-label="Example receipt">
      <div className="es-site-hstrip" data-gl="receipt">
        <span className="es-site-m es-site-hstrip-head">EXAMPLE · {EXAMPLE.today} DECEMBER</span>
        {STRIP_ROWS.map(([k, v], i) => (
          <span key={k} className={`es-site-hstrip-row${i === STRIP_ROWS.length - 1 ? " es-site-hstrip-total" : ""}`}>
            <span>{k}</span>
            <span className="es-site-m es-site-tn" data-gl="count">
              {v}
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** Decorative: a phone with its signal crossed out and the ring and number still there. */
export function OfflineArt() {
  return (
    <svg className="es-site-offline-art" viewBox="0 0 120 150" width="120" height="150" aria-hidden="true" focusable="false">
      <rect x="14" y="6" width="92" height="138" rx="14" fill="var(--s-surface)" stroke="var(--s-ink)" strokeWidth="3" />
      {/* the signal bars, crossed out */}
      <g stroke="var(--s-ink-3)" strokeWidth="3" strokeLinecap="round">
        <path d="M70 28v-4M77 28v-8M84 28v-12M91 28v-16" />
      </g>
      <path d="M64 12L96 34" stroke="var(--s-accent)" strokeWidth="3.5" strokeLinecap="round" />
      {/* the ring and the number, still showing */}
      <path d="M36.5 87.5 A22 22 0 0 1 60 62" fill="none" stroke="var(--s-rule-strong)" strokeWidth="3" strokeLinecap="round" strokeDasharray="0.01 6" />
      <path d="M60 62 A22 22 0 1 1 36.5 87.5" fill="none" stroke="var(--s-ink)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="36.5" cy="87.5" r="5" fill="var(--s-accent)" stroke="var(--s-surface)" strokeWidth="2.5" />
      <rect x="48" y="80" width="24" height="7" rx="2" fill="var(--s-ink)" />
      <rect x="52" y="91" width="16" height="3.5" rx="1.75" fill="var(--s-rule-strong)" />
      <rect x="30" y="120" width="60" height="12" rx="6" fill="var(--s-ink)" />
    </svg>
  );
}

/* ── what you get ─────────────────────────────────────────────── */

const GET = [
  { n: "01", title: "One number for today", body: "Open the app and see what you can spend today. No dashboard to read first." },
  {
    n: "02",
    title: "Fixed costs handled",
    body: "Add EMI, SIP and rent once. They come off before your daily number is worked out.",
  },
  { n: "03", title: "Ask before you buy", body: "Put it on the wishlist and get a plain answer: go ahead, not yet or no room." },
  { n: "04", title: "Works with no signal", body: "Log on the metro or in a lift. It syncs when you are back online." },
];

export function WhatYouGet() {
  return (
    <section className="es-site-get" aria-labelledby="get-title">
      <div className="es-site-wrap es-site-get-in">
        <h2 id="get-title" className="es-site-m es-site-label es-site-get-head">
          WHAT YOU GET
        </h2>
        <ol className="es-site-get-list">
          {GET.map((g) => (
            <li key={g.n} className="es-site-row">
              <span className="es-site-m es-site-row-n" data-gl="ink" data-ink="check">
                {g.n}
              </span>
              <h3 className="es-site-d es-site-row-title">{g.title}</h3>
              <p className="es-site-row-body">{g.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ── the month, as one receipt ────────────────────────────────── */

const RECEIPT: { day: string; total: string; rows: [string, string, string][] }[] = [
  { day: "12 DEC", total: "330", rows: [["Lunch", "Food", "240"], ["Auto", "Travel", "90"]] },
  { day: "7 DEC", total: "5,000", rows: [["Index fund SIP", "Invest", "5,000"]] },
  { day: "5 DEC", total: "12,000", rows: [["Home loan EMI", "Bills", "12,000"]] },
  { day: "3 DEC", total: "460", rows: [["Groceries", "Food", "460"]] },
];

export function MonthReceiptDemo() {
  return (
    <section className="es-site-ridge" aria-labelledby="receipt-title">
      <div className="es-site-wrap es-site-split">
        <div className="es-site-split-copy">
          <p className="es-site-m es-site-label es-site-label-2">THE MONTH, AS ONE RECEIPT</p>
          <h2 id="receipt-title" className="es-site-d es-site-h2">
            Every expense, down{" "}
            <span data-gl="ink" data-ink="underline">
              one paper receipt
            </span>
            .
          </h2>
          <p className="es-site-lead">
            Grouped by day with dashed rules, the way a till roll prints. Search it, sort it newest or largest, tap a row
            to change it. An example month is shown.
          </p>
        </div>
        <div className="es-site-split-fig">
          <div
            className="es-site-receipt"
            data-gl="receipt"
            role="img"
            aria-label="Example month receipt for December, 6 entries, newest first: 12 December, lunch 240 and auto 90; 7 December, index fund SIP 5,000; 5 December, home loan EMI 12,000; 3 December, groceries 460."
          >
            <div className="es-site-m es-site-rc-head" aria-hidden="true">
              <span>DECEMBER · EXAMPLE</span>
              <span>6 ENTRIES</span>
            </div>
            <div className="es-site-rc-sort" aria-hidden="true">
              <span className="es-site-rc-on">Newest</span>
              <span>Largest</span>
            </div>
            {RECEIPT.map((g) => (
              <div key={g.day} aria-hidden="true">
                <div className="es-site-m es-site-rc-day">
                  <span>{g.day}</span>
                  <span>₹ {g.total}</span>
                </div>
                {g.rows.map(([name, cat, amt]) => (
                  <div key={name} className="es-site-rc-row">
                    <span>
                      {name}
                      <small> · {cat}</small>
                    </span>
                    <span className="es-site-m">{amt}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── a day with it ────────────────────────────────────────────── */

const DAY = [
  { when: "MORNING", title: "Open it", what: `The number is waiting: ₹${formatINR(EXAMPLE_AFTER)} for today.` },
  { when: "LUNCH", title: "Log a spend", what: `₹${EXAMPLE.lunch} in a few taps. It is shared over the days left, so each one gets a little smaller.` },
  { when: "THE 20TH", title: "EMI logs itself", what: `₹${formatINR(EXAMPLE.emi)} goes in on its day. You did nothing.` },
  { when: "9 PM", title: "An evening note", what: "A quiet nudge, if you turn notifications on." },
  { when: "MIDNIGHT", title: "A new number", what: "Worked out again for tomorrow. What you overspend today is shared over the days left." },
];

export function DayWithIt() {
  return (
    <section className="es-site-day" aria-labelledby="day-title">
      <div className="es-site-wrap es-site-pad-y">
        <p className="es-site-m es-site-label">A DAY WITH IT</p>
        <h2 id="day-title" className="es-site-d es-site-h2">
          It takes about ten seconds a day.
        </h2>
        <ol className="es-site-tls">
          {DAY.map((d) => (
            <li key={d.when} className="es-site-tl">
              <span className="es-site-tl-node" aria-hidden="true" />
              <span className="es-site-m es-site-tl-when">{d.when}</span>
              <h3 className="es-site-d es-site-tl-title">{d.title}</h3>
              <p>{d.what}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ── should I? ────────────────────────────────────────────────── */

const ASKS: { item: string; price: string; fold: "go" | "wait" | "over"; stamp: string; sentence: string }[] = [
  { item: "Running shoes", price: "₹3,200", fold: "go", stamp: "GO AHEAD", sentence: "Fits inside this month." },
  { item: "Headphones", price: "₹9,500", fold: "wait", stamp: "NOT YET", sentence: "Fits next month, not this one." },
  { item: "Phone upgrade", price: "₹62,000", fold: "over", stamp: "NO ROOM", sentence: "More than the month can hold." },
];

/** The three folded-paper pieces, one per verdict. Decorative. */
function Fold({ kind }: { kind: "go" | "wait" | "over" }) {
  const common = { viewBox: "0 0 96 76", width: "100%", height: "100%", "aria-hidden": true, focusable: false, style: { overflow: "visible" } } as const;
  if (kind === "go")
    return (
      <svg {...common}>
        <path d="M44 34 L8 56 L21 35 Z" fill="var(--s-paper)" stroke="var(--s-ink)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M45 34 L15 9 L41 49 Z" fill="var(--s-surface)" stroke="var(--s-ink)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M44 33 L63 36 L53 68 L37 50 Z" fill="var(--s-paper)" stroke="var(--s-ink)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M47 34 L83 11 L59 51 Z" fill="var(--s-surface)" stroke="var(--s-ink)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M51 33 L77 7 L83 13 L57 38 Z" fill="var(--s-surface)" stroke="var(--s-ink)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M77 7 L93 4 L83 16 Z" fill="var(--s-ink)" />
      </svg>
    );
  if (kind === "wait")
    return (
      <svg {...common}>
        <path d="M5 22 L91 6 L47 64 Z" fill="var(--s-surface)" stroke="var(--s-accent)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M91 6 L47 64 L41 37 Z" fill="var(--s-paper)" stroke="var(--s-accent)" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M5 22 L41 37 L91 6" fill="none" stroke="var(--s-accent)" strokeWidth="2.1" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg {...common}>
      <path
        d="M19 32 L33 11 L58 7 L79 19 L86 43 L71 64 L44 70 L23 57 Z"
        fill="var(--s-surface)"
        stroke="var(--s-rule-strong)"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M33 11 L47 35 L19 32 M47 35 L79 19 M47 35 L86 43 M47 35 L71 64 M47 35 L44 70 M47 35 L23 57"
        fill="none"
        stroke="var(--s-rule-strong)"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShouldI() {
  return (
    <section className="es-site-wish" aria-labelledby="ask-title">
      <div className="es-site-wrap es-site-pad-y">
        <p className="es-site-m es-site-label">SHOULD I?</p>
        <h2 id="ask-title" className="es-site-d es-site-h2">
          Ask{" "}
          <span data-gl="ink" data-ink="circle">
            before
          </span>{" "}
          you buy it.
        </h2>
        <p className="es-site-lead">
          Put what you want on the wishlist. Ask the month. It answers go ahead, not yet or no room. The items below are
          examples.
        </p>
        <ul className="es-site-asks">
          {ASKS.map((a) => (
            <li key={a.item} className={`es-site-ask es-site-ask-${a.fold}`}>
              <span className={`es-site-fold es-site-fold-${a.fold}`} aria-hidden="true">
                <Fold kind={a.fold} />
              </span>
              <span className="es-site-m es-site-ask-stamp" data-gl="stamp">
                {a.stamp}
              </span>
              <span className="es-site-d es-site-ask-item">{a.item}</span>
              <span className="es-site-m es-site-ask-price" data-gl="count">
                {a.price}
              </span>
              <span className="es-site-ask-sentence">{a.sentence}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ── your data ────────────────────────────────────────────────── */

const KEEPS = [
  "Your email and a hashed password",
  "What you log: amount, category, date, note",
  "Your budget and your recurring expenses",
  "The device name you sign in from",
];
const NEVER = [
  "Your bank login, card number, UPI PIN or OTP",
  "Your SMS or your email",
  "Selling your data",
  "Advertising or cross-site tracking tools",
];

export function Keeps({ privacyHref }: { privacyHref: string }) {
  return (
    <section id="keeps" className="es-site-keeps" aria-labelledby="keeps-title">
      <div className="es-site-wrap es-site-pad-y">
        <p className="es-site-m es-site-label">YOUR DATA</p>
        <h2 id="keeps-title" className="es-site-d es-site-h2">
          <span data-gl="ink" data-ink="underline">
            Plain
          </span>{" "}
          about what it keeps.
        </h2>
        <div className="es-site-keeps-cols">
          <div>
            <h3 className="es-site-m es-site-keeps-head">WHAT IT KEEPS</h3>
            <ul>
              {KEEPS.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="es-site-m es-site-keeps-head">WHAT IT NEVER TOUCHES</h3>
            <ul>
              {NEVER.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="es-site-keeps-more">
          <a href={privacyHref}>The privacy page</a> lists everything in full, including who handles it for us.
        </p>
        <p className="es-site-keeps-bank">
          <b>It does not connect to your bank.</b> You type in what you spend, so the number is always yours.
        </p>
      </div>
    </section>
  );
}
