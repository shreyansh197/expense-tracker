import type { Metadata, Viewport } from "next";
import { LEGAL } from "@/lib/legalInfo";
import { appBase, appHost, appHref, appUrl, landingCanonical, landingHosts, usingPlaceholderApp } from "@/lib/landing";
import { HeroLive } from "./HeroLive";
import { Trick } from "./Trick";
import { Story } from "./Story";
import { DayWithIt, HeroStrip, Keeps, MonthReceiptDemo, OfflineArt, Problem, ShouldI, WhatYouGet } from "./Extras";
import { AppIcon, Mark } from "./Mark";
import { PaperGL } from "./gl/PaperGL";

/**
 * The public landing page. Served at /site on any host, and at "/" on the
 * bare domain when NEXT_PUBLIC_LANDING_HOST names it (src/proxy.ts).
 *
 * A server component with two client islands: the hero (HeroLive: the
 * sliders) and PaperGL, which, after the first paint, loads three.js and
 * GSAP on demand for the WebGL paper, the 3D phone and all of the page's
 * motion (gl/). The rest is HTML and CSS. The page reads fully without
 * script, without WebGL and with reduced motion: every effect's final state
 * is the markup itself. Section rhythm, top
 * to bottom, light (L) and dark (D), never two dark in a row: hero L, problem D,
 * what you get L, the numbers band D, how it works L, the receipt L, a day D,
 * should I L, your data L, install L, questions L, the closing call D. The
 * design is fixed: it does not follow the device or the stored theme. Links into
 * the app are plain <a> elements, not next/link: this page has no app
 * providers, so leaving it is a full page load into the app's own shell.
 *
 * Honesty rules (pinned by landing.contract.test.ts): no store badges, no
 * user counts, quotes or ratings, no claim that is not true of the app today.
 */

/** The landing page is one fixed two-tone design: the status bar is the hero's paper whatever the device theme. */
export const viewport: Viewport = { themeColor: "#eeeae1", colorScheme: "light" };

const TITLE = "ExpenStream: what can you spend today?";
const DESCRIPTION =
  "ExpenStream turns what comes in each month, less your EMIs and SIPs, into one number for today.";
const CANONICAL = landingCanonical();

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: CANONICAL },
  openGraph: { title: TITLE, description: DESCRIPTION, url: CANONICAL, siteName: "ExpenStream", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  // Installing happens from the app's own address, not from this page.
  manifest: null,
  appleWebApp: null,
};

/** The primary buttons: NEXT_PUBLIC_APP_URL, else the placeholder address. */
const APP = appHref("/", appBase());
/** Privacy and terms live in the app's deployment: relative while no app address is set. */
const PRIVACY = appHref("/privacy");
const TERMS = appHref("/terms");

const INSTALL = [
  {
    id: "iphone",
    title: "iPhone or iPad, in Safari",
    steps: ["Open the app address in Safari.", "Tap the Share button.", "Choose Add to Home Screen."],
  },
  {
    id: "android",
    title: "Android phone or tablet, in Chrome",
    steps: ["Open the app address in Chrome.", "Open the menu at the top right.", "Choose Install app, or Add to Home screen."],
  },
];

const FAQ = [
  {
    q: "Is it financial advice?",
    a: "No. The daily number is an estimate from the figures you give it.",
  },
  { q: "What does it cost?", a: "Free." },
];

function OpenApp({ size }: { size: "sm" | "lg" | "xl" }) {
  return (
    <a className={`es-site-btn es-site-btn-${size}`} href={APP}>
      Open the app
    </a>
  );
}

export default function LandingPage() {
  // Only once the bare domain is set up and the app has its own address: an
  // app installed from this address before the move is sent on to the app.
  const installedTo = appUrl() && landingHosts().length > 0 ? APP : null;
  const placeholder = usingPlaceholderApp();

  return (
    <>
      <a className="es-site-skip" href="#main">
        Skip to content
      </a>
      {/* The WebGL paper, the 3D phone and the motion: loaded on demand, renders nothing itself. */}
      <PaperGL />

      <div className="es-site-wrap">
        <header className="es-site-top">
          <span className="es-site-brand es-site-d">
            <Mark size={32} />
            ExpenStream
          </span>
          <nav className="es-site-nav" aria-label="Main">
            <a className="es-site-nl" href="#how">
              How it works
            </a>
            <a className="es-site-nl" href="#keeps">
              Privacy
            </a>
            <a className="es-site-nl" href="#install">
              Install
            </a>
            <OpenApp size="sm" />
          </nav>
        </header>
      </div>

      <main id="main">
        <HeroLive
          installedTo={installedTo}
          lead={
            <>
              <h1 id="hero-title" className="es-site-d es-site-h1" data-gl="ink" data-ink="underline">
                What can you spend today?
              </h1>
              <p className="es-site-lede">
                Salary lands, EMIs and SIPs leave, and by the 18th you are guessing. ExpenStream turns what comes in each
                month into one number for today, worked out in the open.
              </p>
            </>
          }
          after={
            <>
              <div className="es-site-actions">
                <OpenApp size="lg" />
              </div>
              <p className="es-site-fine">
                Free. Works offline. Export or delete your data any time.{" "}
                <a className="es-site-plain" href="#how">
                  See how it works
                </a>
              </p>
            </>
          }
        />

        <HeroStrip />
        <Problem />
        <WhatYouGet />
        <Trick />
        <Story />
        <MonthReceiptDemo />
        <DayWithIt />
        <ShouldI />
        <Keeps privacyHref={PRIVACY} />

        <section id="install" className="es-site-install" aria-labelledby="install-title">
          <div className="es-site-wrap es-site-pad-y">
            <AppIcon size={72} />
            <p className="es-site-m es-site-label es-site-label-2">PUT IT ON YOUR PHONE</p>
            <h2 id="install-title" className="es-site-d es-site-h2">
              No store needed. Add it to your home screen.
            </h2>
            <div className="es-site-offline">
              <OfflineArt />
              <p className="es-site-lead">Installed, it opens straight to today&apos;s number and works with no signal.</p>
            </div>
            <div className="es-site-host">
              <span>{appHost()}</span>
              {placeholder && <span className="es-site-m es-site-host-tag">PLACEHOLDER ADDRESS</span>}
            </div>
            <div className="es-site-install-grid">
              {INSTALL.map((d) => (
                <div key={d.id}>
                  <h3 className="es-site-h3">{d.title}</h3>
                  <ol className="es-site-install-steps">
                    {d.steps.map((st) => (
                      <li key={st}>{st}</li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="es-site-faq" aria-labelledby="faq-title">
          <div className="es-site-wrap">
            <h2 id="faq-title" className="es-site-m es-site-label">
              QUESTIONS
            </h2>
            <div className="es-site-qas">
              {FAQ.map((f) => (
                <div key={f.q} className="es-site-qa">
                  <h3>{f.q}</h3>
                  <p>{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="es-site-endwrap">
          <section id="open" className="es-site-end" aria-labelledby="end-title">
            <h2 id="end-title" className="es-site-d es-site-end-title">
              Find out what{" "}
              <span data-gl="ink" data-ink="underline">
                today
              </span>{" "}
              is worth.
            </h2>
            <OpenApp size="xl" />
          </section>
        </div>
      </main>

      <footer className="es-site-foot">
        <div className="es-site-wrap es-site-foot-in">
          <span className="es-site-foot-brand">
            <Mark size={24} />
            <span>ExpenStream · made in India</span>
          </span>
          <nav aria-label="Legal and contact">
            <a href={PRIVACY}>Privacy</a>
            <a href={TERMS}>Terms</a>
            <a href={`mailto:${LEGAL.email}`}>Contact</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
