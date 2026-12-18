import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { layoutInk, mountInk, unmountInk, type InkMount } from "./ink";
import { STAMP_EASE, STAMP_FROM, figureAt, parseFigure, receiptTween, stampTiming, startsInView } from "./fxMath";
import { STORY_PINNED, STORY_STACKED } from "./storyFrame";
import type { PaperScene } from "./paperScene";
import type { PhoneScene } from "./phoneScene";

/**
 * Every bit of motion on the landing page, on GSAP and ScrollTrigger. Loaded
 * on demand by PaperGL.tsx, after the first paint. Driven by the data
 * attributes the server already rendered:
 *
 *   data-gl="receipt"  feeds down out of a slot: clip-path inset(0 0 100% 0)
 *                      → inset(0 0 0% 0), 18px down, power2.out
 *   data-gl="ink"      a hand-drawn underline, circle or check (ink.ts),
 *                      drawn with strokeDashoffset
 *   data-gl="stamp"    lands like a rubber stamp (scale 2.2, opacity 0, a
 *                      slight tilt → 1, 1, 0 on back.out(2)), and presses a
 *                      ripple into the WebGL paper on impact
 *   data-gl="count"    counts up from 0, keeping its own symbol, commas and
 *                      decimals (fxMath.ts), with tabular digits
 *   [data-steps]       scrubs the 3D phone through "How it works"
 *   the page scroll    scrubs the paper shader's uScrollProgress
 *
 * Anything already on screen when this starts keeps its final state, so
 * nothing the visitor has already read blinks out. With reduced motion,
 * nothing moves: the ink is drawn in full and everything else stays as the
 * server rendered it. Returns a cleanup that reverts every inline style.
 */

export type FxApi = { revealPhone: (canvas: HTMLCanvasElement, hero: boolean) => void; stop: () => void };

export function startFx(doc: Document, opts: { reduced: boolean; paper: PaperScene | null; phone: PhoneScene | null }): FxApi {
  const win = doc.defaultView!;
  const { reduced, paper, phone } = opts;
  gsap.registerPlugin(ScrollTrigger);
  // Phones and iPads: the address bar showing and hiding is not a resize
  // (no refresh, no jump); a real one, or turning the device, is.
  ScrollTrigger.config({ ignoreMobileResize: true });
  const all = <T extends Element = HTMLElement>(sel: string) => Array.from(doc.querySelectorAll<T & Element>(sel)) as T[];

  // ── ink: drawn in full under reduced motion, drawn on scroll otherwise ──
  const inks = all<HTMLElement>('[data-gl="ink"]')
    .map(mountInk)
    .filter((m): m is InkMount => m !== null);
  layoutInk(inks);
  const relayout = () => layoutInk(inks);
  // Late fonts move every trigger: measure again once they are in.
  doc.fonts?.ready.then(() => (reduced ? relayout() : ScrollTrigger.refresh()));
  ScrollTrigger.addEventListener("refresh", relayout);
  if (reduced) win.addEventListener("resize", relayout, { passive: true });
  // Turning a phone or iPad: some browsers report the old size at
  // orientationchange, so measure again once it has settled (debounced).
  let turnTimer = 0;
  const onTurn = () => {
    win.clearTimeout(turnTimer);
    turnTimer = win.setTimeout(() => (reduced ? relayout() : ScrollTrigger.refresh()), 300);
  };
  win.addEventListener("orientationchange", onTurn, { passive: true });
  // clip-path inset(), or its -webkit- form (GSAP prefixes it itself where needed)
  const canClip = !!win.CSS?.supports && (win.CSS.supports("clip-path", "inset(0 0 0 0)") || win.CSS.supports("-webkit-clip-path", "inset(0 0 0 0)"));

  const ctx = gsap.context(() => {});
  const mm = gsap.matchMedia();

  if (!reduced) {
    ctx.add(() => {
      const vh = win.innerHeight;
      // Read every position first, then write.
      const tops = new Map<Element, number>();
      for (const el of all('[data-gl="receipt"], [data-gl="stamp"], [data-gl="count"]')) tops.set(el, el.getBoundingClientRect().top);
      const fresh = (el: Element) => !startsInView(tops.get(el) ?? 0, vh);

      // ── ink ──
      inks.forEach((m, i) => {
        gsap.fromTo(
          m.path,
          { strokeDasharray: 1, strokeDashoffset: 1 },
          {
            strokeDashoffset: 0,
            duration: m.kind === "check" ? 0.45 : 0.9,
            delay: m.kind === "check" ? 0.1 + (i % 4) * 0.12 : 0.25,
            ease: "power1.inOut",
            scrollTrigger: { trigger: m.target, start: "top 82%", once: true },
          },
        );
      });

      // ── receipts ──
      for (const el of all('[data-gl="receipt"]')) {
        if (!fresh(el)) continue;
        const rt = receiptTween(canClip);
        gsap.fromTo(el, rt.from, { ...rt.to, scrollTrigger: { trigger: el, start: "top 85%", once: true } });
      }

      // ── stamps: a row lands one after another ──
      const rows = new Map<Element, HTMLElement[]>();
      for (const el of all('[data-gl="stamp"]')) {
        if (!fresh(el)) continue;
        const row = el.closest("ul, ol") ?? el;
        rows.set(row, [...(rows.get(row) ?? []), el]);
      }
      rows.forEach((stamps, row) => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: row, start: "top 78%", once: true } });
        stamps.forEach((el, i) => {
          const t = stampTiming(i);
          tl.fromTo(
            el,
            { ...STAMP_FROM, rotation: t.tilt },
            { scale: 1, opacity: 1, rotation: 0, duration: t.duration, ease: STAMP_EASE, clearProps: "transform,opacity" },
            t.delay,
          );
          tl.call(
            () => {
              const r = el.getBoundingClientRect();
              paper?.pulse(r.left + r.width / 2, r.top + r.height / 2, 0.9);
            },
            undefined,
            t.impact,
          );
        });
      });

      // ── ledger count-ups ──
      const counts = all('[data-gl="count"]').filter(fresh);
      const widths = counts.map((el) => el.getBoundingClientRect().width);
      const rightAligned = counts.map((el) => {
        const p = el.parentElement;
        return !!p && p.lastElementChild === el && win.getComputedStyle(p).justifyContent === "space-between";
      });
      counts.forEach((el, i) => {
        const final = el.textContent ?? "";
        const fig = parseFigure(final);
        if (!fig) return;
        const state = { k: 0 };
        gsap.to(state, {
          k: 1,
          duration: 1.2,
          ease: "power2.out",
          scrollTrigger: {
            trigger: el,
            start: "top 92%",
            once: true,
            onEnter: () => {
              el.style.minWidth = `${Math.ceil(widths[i])}px`;
              if (rightAligned[i]) el.style.textAlign = "right";
              el.textContent = figureAt(fig, 0);
            },
          },
          onUpdate: () => {
            el.textContent = figureAt(fig, state.k);
          },
          onComplete: () => {
            el.textContent = final;
            el.style.removeProperty("min-width");
            el.style.removeProperty("text-align");
          },
        });
      });

      // ── the verdict folds drift, only while on screen ──
      const asks = doc.querySelector(".es-site-asks");
      const go = doc.querySelector(".es-site-fold-go");
      const wait = doc.querySelector(".es-site-fold-wait");
      const over = doc.querySelector(".es-site-fold-over");
      const loops: (gsap.core.Tween | gsap.core.Timeline)[] = [];
      if (go) loops.push(gsap.fromTo(go, { y: 3, rotation: -3 }, { y: -11, rotation: 3, duration: 1.7, ease: "sine.inOut", yoyo: true, repeat: -1, paused: true }));
      if (wait) loops.push(gsap.fromTo(wait, { x: -6, y: 4, rotation: -7 }, { x: 8, y: -8, rotation: -1, duration: 1.8, ease: "sine.inOut", yoyo: true, repeat: -1, paused: true }));
      if (over)
        loops.push(
          gsap
            .timeline({ repeat: -1, paused: true })
            .to(over, { scaleX: 1.13, scaleY: 0.85, duration: 0.3, ease: "power2.in" }, 2.8)
            .to(over, { y: -8, scaleX: 0.97, scaleY: 1.04, duration: 0.4, ease: "power2.out" })
            .to(over, { y: 0, scaleX: 1, scaleY: 1, duration: 0.5, ease: "bounce.out" }),
        );
      if (asks && loops.length)
        ScrollTrigger.create({
          trigger: asks,
          start: "top bottom",
          end: "bottom top",
          onToggle: (self) => loops.forEach((t) => (self.isActive ? t.play() : t.pause())),
        });

      // ── the paper follows the scroll ──
      if (paper) {
        const s = { p: 0 };
        gsap.to(s, {
          p: 1,
          ease: "none",
          scrollTrigger: { trigger: doc.documentElement, start: "top top", end: "bottom bottom", scrub: true, onRefresh: (self) => paper.setScroll(self.progress) },
          onUpdate: () => paper.setScroll(s.p),
        });
        ScrollTrigger.addEventListener("refresh", paper.measure);
      }
    });

    // ── "How it works": the 3D phone scrubs through the three screens ──
    const steps = doc.querySelector<HTMLElement>("[data-steps]");
    const stk = doc.querySelector<HTMLElement>(".es-site-stk");
    if (phone && steps && stk) {
      const stepEls = all<HTMLElement>("[data-step]");
      let lastStep = 0;
      // Pinned: wide and tall enough (site.css pins .es-site-stk under the same query).
      mm.add(STORY_PINNED, () => {
        const dim = (p: number) => {
          const step = p < 0.33 ? 1 : p < 0.66 ? 2 : 3;
          if (step === lastStep) return;
          lastStep = step;
          stepEls.forEach((el) => gsap.to(el, { opacity: Number(el.dataset.step) === step ? 1 : 0.55, duration: 0.3, overwrite: true }));
        };
        ScrollTrigger.create({
          trigger: steps,
          start: "top center",
          // done while the third step is still in view, so it ends on the finished Today screen
          end: "bottom 75%",
          scrub: true,
          onUpdate: (self) => {
            phone.setStory(self.progress);
            dim(self.progress);
          },
          onRefresh: (self) => {
            phone.setStory(self.progress);
            dim(self.progress);
          },
        });
        return () => {
          lastStep = 0;
          gsap.set(stepEls, { clearProps: "opacity" });
        };
      });
      // Narrow or short (a phone held sideways): the phone sits above the steps; it plays through as it passes.
      mm.add(STORY_STACKED, () => {
        ScrollTrigger.create({
          trigger: stk,
          start: "top 85%",
          end: "bottom 35%",
          scrub: true,
          onUpdate: (self) => phone.setStory(self.progress),
          onRefresh: (self) => phone.setStory(self.progress),
        });
      });
    }
  }

  return {
    revealPhone(canvas: HTMLCanvasElement, hero: boolean) {
      const root = doc.documentElement;
      const still = canvas.parentElement?.querySelector<HTMLElement>(".es-site-rig, .es-site-persp");
      if (reduced || !still || !hero) {
        root.classList.add("es-site-gl3d");
        return;
      }
      // Cross-fade from the HTML phone to the 3D one, which settles in.
      ctx.add(() => {
        gsap.fromTo(canvas, { opacity: 0 }, { opacity: 1, duration: 0.7, ease: "power1.out", clearProps: "opacity" });
        gsap.to(still, {
          opacity: 0,
          duration: 0.7,
          ease: "power1.out",
          onComplete: () => {
            root.classList.add("es-site-gl3d");
            gsap.set(still, { clearProps: "opacity" });
          },
        });
        const pose = { rotY: -13, rotX: 5 };
        gsap.to(pose, { rotY: -7, rotX: 3, duration: 1.4, ease: "expo.out", onUpdate: () => phone?.setHero(pose.rotY, pose.rotX) });
      });
    },
    stop() {
      ScrollTrigger.removeEventListener("refresh", relayout);
      if (paper) ScrollTrigger.removeEventListener("refresh", paper.measure);
      win.removeEventListener("resize", relayout);
      win.removeEventListener("orientationchange", onTurn);
      win.clearTimeout(turnTimer);
      mm.revert();
      ctx.revert();
      inks.forEach(unmountInk);
    },
  };
}
