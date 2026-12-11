"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MonthRing, monthProgress } from "@/components/paper/MonthRing";
import "@/components/paper/paper.css";

/** Fired once the ring has landed on the screen's mark (or faded, if there is none). */
export const SPLASH_LANDED = "es:splash-landed";

let landed = false;
/** True once this page load's splash is over — a mark mounted later shows at once. */
export function splashHasLanded(): boolean {
  return landed;
}

/** The screens a launch opens on. Pages reached from an email or a link skip the splash. */
const LAUNCH_ROUTES = new Set(["/", "/analytics", "/business", "/settings"]);

/** The ring on screen, in CSS px. The iOS launch images draw it the same size, dead centre. */
export const SPLASH_RING_PX = 150;

type Phase = "boot" | "draw" | "fly" | "fade" | "gone";

/**
 * Open the app, see your month.
 *
 *   0 ms    The server-rendered first paint is already this: paper, and
 *           the month as an empty ring of dots — the same picture as the
 *           iOS launch image, so there is no dark screen and no jump.
 *   200     The month draws in, clockwise from the 1st, to today.
 *   620     Today lands with a thump; the name and the date come in.
 *   1350    The ring flies to the screen's mark — the badge in Home's
 *           corner, or the ring on the sign-in screen — and the paper
 *           lifts away from the screen underneath. No mark (another
 *           route, still loading): it fades instead.
 *
 * The mark on screen stays hidden until SPLASH_LANDED, so at the moment
 * of landing there is only ever one ring.
 */
/** Set once the full launch animation has played on this device. */
const SPLASH_SEEN_KEY = "expenstream-splash-seen";

export function LaunchSplash() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>(() => (LAUNCH_ROUTES.has(pathname) ? "boot" : "gone"));
  const [month, setMonth] = useState<{ p: number; day: number; days: number } | null>(null);
  const [flight, setFlight] = useState<{ x: number; y: number; s: number } | null>(null);
  const ringBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));
    const land = () => {
      landed = true;
      window.dispatchEvent(new Event(SPLASH_LANDED));
    };
    if (phase === "gone") {
      land();
      return;
    }
    // The full draw-in plays the first time the app is ever opened. After
    // that the launch is a short fade: Apple asks apps to launch at once,
    // and not to turn every launch into a branding moment.
    let seen = false;
    try {
      seen = localStorage.getItem(SPLASH_SEEN_KEY) === "1";
      localStorage.setItem(SPLASH_SEEN_KEY, "1");
    } catch {
      /* private mode: play it */
    }
    const reduce = seen || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

    later(() => {
      setMonth(monthProgress());
      setPhase("draw");
    }, reduce ? 0 : 60);

    const tryFly = (tries: number) => {
      // The first mark actually on screen: Today's header on a phone, the
      // head of the standing dock on an iPad (the header's is hidden there).
      const target = Array.from(document.querySelectorAll<HTMLElement>("[data-es-mark-target]")).find(
        (el) => el.getBoundingClientRect().width > 0,
      );
      const ring = ringBox.current;
      if (target && ring && !reduce) {
        const t = target.getBoundingClientRect();
        const r = ring.getBoundingClientRect();
        if (t.width > 0) {
          setFlight({
            x: t.left + t.width / 2 - (r.left + r.width / 2),
            y: t.top + t.height / 2 - (r.top + r.height / 2),
            s: t.width / r.width,
          });
          setPhase("fly");
          later(() => {
            land();
            setPhase("gone");
          }, 600);
          return;
        }
      }
      if (tries > 0 && !reduce) {
        later(() => tryFly(tries - 1), 100);
        return;
      }
      setPhase("fade");
      later(() => {
        land();
        setPhase("gone");
      }, reduce ? 160 : 340);
    };
    // Up to 1.2s more for the screen to mount its mark (a cold start
    // can still be reading the ledger); after that it simply fades.
    later(() => tryFly(12), reduce ? 250 : 1350);

    // Nobody has to sit through it: a tap or a key ends the splash at once.
    const skip = () => {
      timers.forEach(clearTimeout);
      land();
      setPhase("gone");
    };
    window.addEventListener("pointerdown", skip, { once: true });
    window.addEventListener("keydown", skip, { once: true });

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
    };
    // Runs once per page load: the splash is for a launch, not a navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "gone") return null;

  const drawing = phase !== "boot" && month !== null;
  return (
    <div className="es-tokens">
      <div
        className="es-launch"
        data-phase={phase}
        role="status"
        aria-live="polite"
        aria-label={month ? `ExpenStream. Day ${month.day} of ${month.days}.` : "ExpenStream is opening"}
      >
        <div
          ref={ringBox}
          className="es-launch-ring"
          style={
            flight
              ? { transform: `translate(${flight.x.toFixed(1)}px, ${flight.y.toFixed(1)}px) scale(${flight.s.toFixed(3)})` }
              : undefined
          }
        >
          <MonthRing
            p={drawing ? month.p : 0}
            size={SPLASH_RING_PX}
            today={drawing}
            solidClass="es-launch-solid"
            dotClass="es-launch-dot"
          />
        </div>
        <div className="es-launch-words" aria-hidden="true">
          <span className="es-display es-launch-name">ExpenStream</span>
          <span className="es-mono es-launch-day">{month ? `DAY ${month.day} OF ${month.days}` : " "}</span>
        </div>
      </div>
    </div>
  );
}
