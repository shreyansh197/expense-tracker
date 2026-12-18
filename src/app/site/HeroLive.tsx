"use client";

import { useEffect, useState, type ReactNode } from "react";
import { TRY, dailyFigure, formatINR } from "@/lib/landing";

/**
 * The landing page's one client island: the hero.
 *
 * The copy around it is server-rendered and passed in (`lead`, `after`); this
 * adds only what needs a browser:
 *   - the "Try it" card: two sliders (what comes in each month, EMI and SIP)
 *     and the daily figure they make, worked as the app works it for a month
 *     started on the 12th; the phone beside it mirrors it (big number and
 *     "Still to go");
 *   - sending an installed copy of the app that opens on this page (one
 *     installed from this address before the app moved) on to the app.
 *
 * The sliders are the only state, and they set only what they show. The
 * phone here is the still version. With WebGL, the 3D phone (gl/phoneScene.ts)
 * takes its place and draws its screen from this markup, so it follows the
 * sliders too. All motion lives in gl/ (PaperGL.tsx) and never touches
 * React state.
 */
export function HeroLive({
  lead,
  after,
  installedTo,
}: {
  lead: ReactNode;
  after: ReactNode;
  installedTo: string | null;
}) {
  const [left, setLeft] = useState<number>(TRY.income.start);
  const [fixed, setFixed] = useState<number>(TRY.fixed.start);
  const daily = dailyFigure(left, fixed);
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone && installedTo && new URL(installedTo, location.href).origin !== location.origin) {
      location.replace(installedTo);
    }
  }, [installedTo]);

  const leftText = formatINR(left);
  const fixedText = formatINR(fixed);
  const dailyText = formatINR(daily);

  return (
    <section className="es-site-wrap es-site-hero" aria-labelledby="hero-title">
      <div className="es-site-hero-copy">
        {lead}

        <div className="es-site-try" role="group" aria-labelledby="try-title" data-gl="receipt">
          <p id="try-title" className="es-site-m es-site-label es-site-try-kicker">
            TRY IT · MOVE THE SLIDERS
          </p>
          <div className="es-site-try-row">
            <label htmlFor="try-left">Comes in each month</label>
            <output htmlFor="try-left" className="es-site-m">
              ₹ {leftText}
            </output>
          </div>
          <input
            id="try-left"
            type="range"
            min={TRY.income.min}
            max={TRY.income.max}
            step={TRY.income.step}
            value={left}
            aria-valuetext={`₹${leftText} comes in each month`}
            onChange={(e) => setLeft(Number(e.target.value))}
          />
          <div className="es-site-try-row">
            <label htmlFor="try-fixed">EMI and SIP each month</label>
            <output htmlFor="try-fixed" className="es-site-m">
              ₹ {fixedText}
            </output>
          </div>
          <input
            id="try-fixed"
            type="range"
            min={TRY.fixed.min}
            max={TRY.fixed.max}
            step={TRY.fixed.step}
            value={fixed}
            aria-valuetext={`₹${fixedText} of EMI and SIP each month`}
            onChange={(e) => setFixed(Number(e.target.value))}
          />
          <div className="es-site-try-out">
            <span id="try-result">With {TRY.days} days left, today you can spend</span>
            <output
              htmlFor="try-left try-fixed"
              aria-labelledby="try-result"
              aria-live="polite"
              className="es-site-d es-site-tn es-site-try-fig"
            >
              ₹{dailyText}
            </output>
          </div>
        </div>

        {after}
      </div>

      {/* The same figure, on the phone. Decorative: the card says it all. */}
      <div className="es-site-stage" aria-hidden="true">
        <div className="es-site-hp">
          <div className="es-site-rig">
            <div className="es-site-phone">
              <div className="es-site-screen">
                <span className="es-site-m es-site-scr-kicker">TODAY · 12 DECEMBER</span>
                <span className="es-site-d es-site-tn es-site-scr-amount">₹{dailyText}</span>
                <span className="es-site-scr-cap">{fixed > 0 ? "a day, after EMI and SIP" : "a day, before EMI, SIP and rent"}</span>
                <span className="es-site-scr-rule" />
                <span className="es-site-scr-row">
                  <span>Lunch</span>
                  <span className="es-site-m">₹ 240</span>
                </span>
                <span className="es-site-scr-row">
                  <span>Auto</span>
                  <span className="es-site-m">₹ 90</span>
                </span>
                <span className="es-site-scr-row es-site-scr-row-quiet">
                  <span>Still to go: EMI and SIP</span>
                  <span className="es-site-m">₹ {fixedText}</span>
                </span>
                <span className="es-site-scr-fill" />
                <span className="es-site-scr-log">Log a spend</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
