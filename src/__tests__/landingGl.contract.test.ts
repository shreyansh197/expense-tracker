/// <reference types="jest" />
/**
 * The landing page's WebGL paper, 3D phone and GSAP effects (src/app/site/gl).
 *
 *   - three.js and GSAP are never in a server component or the first load:
 *     only PaperGL.tsx (a client island) reaches them, by dynamic import();
 *   - the pure helpers: count formatting keeps symbols, commas and decimals;
 *     ink strokes are seeded and stay in their box; stamp timing; uniform
 *     clamping; DPR capped at 2;
 *   - the shader never darkens the paper enough to break the contract's
 *     contrast figures;
 *   - the effects are declared in the markup with data-gl attributes, and the
 *     page without them is the finished still.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readSource, stripComments } from "./helpers/contractAssertions";
import { HeroStrip, MonthReceiptDemo, Problem, ShouldI, WhatYouGet } from "@/app/site/Extras";
import { Trick } from "@/app/site/Trick";
import { Story } from "@/app/site/Story";
import { EXAMPLE, EXAMPLE_AFTER, EXAMPLE_BEFORE, formatINR } from "@/lib/landing";
import { figureAt, formatFigure, parseFigure, RECEIPT_FROM, RECEIPT_TO, STAMP_EASE, STAMP_FROM, stampTiming, startsInView } from "@/app/site/gl/fxMath";
import { inkBox, inkPath, rng, seedOf } from "@/app/site/gl/ink";
import {
  MAX_SHADE_FLOOR,
  PAPER_DEFAULTS,
  PAPER_FRAG,
  PAPER_RGB,
  clampUniforms,
  darkestPaper,
  pickDpr,
  pulseEnvelope,
  tiltFromPointer,
  tiltFromScroll,
} from "@/app/site/gl/paperShader";
import { SCREEN, storyKey } from "@/app/site/gl/phoneScreens";
import { STORY_PINNED, STORY_STACKED, storyFrame, storyPinned } from "@/app/site/gl/storyFrame";
import { TOOLBAR_SLACK, canUseThree, glSupport, paperLite, scheduleIdle, significantResize } from "@/app/site/gl/compat";
import { RECEIPT_FROM_NOCLIP, receiptTween } from "@/app/site/gl/fxMath";

const GL = ["PaperGL.tsx", "compat.ts", "fx.ts", "fxMath.ts", "ink.ts", "paperScene.ts", "paperShader.ts", "phoneScene.ts", "phoneScreens.ts", "storyFrame.ts"];
const gl = Object.fromEntries(GL.map((f) => [f, readSource(`app/site/gl/${f}`)]));
const SERVER = ["page.tsx", "layout.tsx", "Extras.tsx", "Story.tsx", "Trick.tsx", "Mark.tsx", "HeroLive.tsx"].map((f) => [f, stripComments(readSource(`app/site/${f}`))] as const);
const css = readSource("app/site/site.css");

const staticImports = (src: string) => [...stripComments(src).matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);

describe("landing GL: loaded on demand, never in a server component", () => {
  test("no landing server component (or the hero island) imports three, GSAP or the GL modules statically", () => {
    for (const [file, src] of SERVER) {
      for (const from of staticImports(src)) {
        expect([file, from]).not.toEqual([file, expect.stringMatching(/^(three|gsap)(\/|$)/)]);
        if (file !== "page.tsx") expect([file, from]).not.toEqual([file, expect.stringContaining("/gl/")]);
      }
    }
    // the page only mounts the loader, which is a client component
    expect(SERVER.find(([f]) => f === "page.tsx")![1]).toContain('import { PaperGL } from "./gl/PaperGL";');
    expect(gl["PaperGL.tsx"]).toMatch(/^"use client";/);
  });

  test("PaperGL reaches three and GSAP only by dynamic import(), after load and idle", () => {
    const src = stripComments(gl["PaperGL.tsx"]);
    // compat.ts is tiny and pure (no three, no GSAP): the idle and WebGL checks
    expect(staticImports(src)).toEqual(["react", "./compat"]);
    expect(src).toContain('import("./paperScene")');
    expect(src).toContain('import("./phoneScene")');
    expect(src).toContain('import("./fx")');
    expect(src).toContain("scheduleIdle(window, () => void go(), 1200)");
    expect(stripComments(gl["compat.ts"])).toContain("requestIdleCallback");
    expect(src).toContain('addEventListener("load", kick, { once: true })');
    expect(src).toContain("return null;");
  });

  test("only the dynamically loaded modules import three and GSAP", () => {
    for (const [file, src] of Object.entries(gl)) {
      const heavy = staticImports(src).filter((f) => /^(three|gsap)(\/|$)/.test(f));
      if (file === "paperScene.ts" || file === "phoneScene.ts") expect(heavy.every((f) => f.startsWith("three"))).toBe(true);
      else if (file === "fx.ts") expect(heavy.sort()).toEqual(["gsap", "gsap/ScrollTrigger"]);
      else expect([file, heavy]).toEqual([file, []]);
    }
  });

  test("the scenes cap DPR, pause when hidden, handle a lost context and dispose everything", () => {
    for (const f of ["paperScene.ts", "phoneScene.ts"]) {
      const src = stripComments(gl[f]);
      expect(src).toContain("pickDpr(win.devicePixelRatio");
      expect(src).toContain('"webglcontextlost"');
      expect(src).toContain('"webglcontextrestored"');
      expect(src).toContain('"visibilitychange"');
      expect(src).toContain("renderer.dispose()");
      expect(src).toContain("canvas.remove()");
      expect(src).toContain('"orientationchange"');
      expect(src).toContain("clearTimeout(resizeTimer)");
    }
    const paper = stripComments(gl["paperScene.ts"]);
    expect(paper).toContain("geometry.dispose()");
    expect(paper).toContain("material.dispose()");
    expect(paper).toContain('canvas.setAttribute("aria-hidden", "true")');
    // reduced motion: no loop, one still frame
    expect(paper).toContain("if (reduced) return;");
    expect(paper).toContain("uWashStrength: { value: reduced ? 0 : PAPER_DEFAULTS.washStrength }");
    // touch: no cursor tilt
    expect(paper).toContain("if (!reduced && fine) win.addEventListener(\"pointermove\"");
    const phone = stripComments(gl["phoneScene.ts"]);
    expect(phone).toContain("new win.IntersectionObserver(");
    expect(phone).toContain("pmrem.dispose()");
  });

  test("the fallbacks: ?fx=0 turns it all off, ?fx=dom keeps WebGL off, reduced motion gets no 3D phone", () => {
    const src = stripComments(gl["PaperGL.tsx"]);
    expect(src).toContain('if (mode === "0") return;');
    expect(src).toContain('const wantGl = mode !== "dom" && canUseThree(glSupport(document));');
    expect(src).toContain('wantGl && !reduced ? import("./phoneScene")');
  });
});

describe("landing GL: the CSS only opens the page up while the canvas is live", () => {
  test("canvas fixed behind, no pointer events; light bands clear only under .es-site-gl; dark bands untouched", () => {
    expect(css).toMatch(/\.es-site-gl-canvas \{[^}]*position: fixed;[^}]*z-index: -1;[^}]*pointer-events: none;/);
    const clear = css.match(/(html\.es-site-gl [^{]+)\{\s*background: transparent;/)![1];
    for (const sel of ["body", ".es-site", ".es-site-how", ".es-site-wish", ".es-site-install", ".es-site-foot"]) expect(clear).toContain(`html.es-site-gl ${sel}`);
    const veil = css.match(/(html\.es-site-gl [^{]+)\{\s*background: color-mix\(in srgb, var\(--s-surface\) 82%, transparent\);/)![1];
    for (const sel of [".es-site-get", ".es-site-ridge", ".es-site-keeps", ".es-site-faq"]) expect(veil).toContain(sel);
    for (const dark of [".es-site-problem", ".es-site-bandwrap", ".es-site-day", ".es-site-endwrap", ".es-site-band", ".es-site-end"]) {
      expect(clear).not.toContain(`${dark},`);
      expect(veil).not.toContain(dark);
    }
    // without the class the html/body paper fallback is as before
    expect(css).toMatch(/html:has\(\.es-site\),\s*html:has\(\.es-site\) body \{\s*background: #eeeae1;/);
  });

  test("the HTML phone steps aside only in the box that holds the 3D one", () => {
    expect(css).toContain("html.es-site-gl3d .es-site-host3d :is(.es-site-rig, .es-site-persp) {\n  visibility: hidden;");
    expect(css).toMatch(/\.es-site-phone3d \{[^}]*pointer-events: none;/);
  });

  test("stamps pivot near their left and fit their word; every figure has tabular digits", () => {
    expect(css).toMatch(/\.es-site-ask-stamp \{[^}]*width: fit-content;[^}]*transform-origin: 20% 50%;/);
    expect(css).toMatch(/\.es-site-tn,\s*\.es-site-m,\s*\[data-gl="count"\] \{\s*font-variant-numeric: tabular-nums;/);
  });
});

describe("landing GL: the effects are declared in the markup", () => {
  const html = {
    problem: renderToStaticMarkup(createElement(Problem)),
    strip: renderToStaticMarkup(createElement(HeroStrip)),
    trick: renderToStaticMarkup(createElement(Trick)),
    asks: renderToStaticMarkup(createElement(ShouldI)),
    get: renderToStaticMarkup(createElement(WhatYouGet)),
    receipt: renderToStaticMarkup(createElement(MonthReceiptDemo)),
  };
  const counts = (h: string) => [...h.matchAll(/data-gl="count"[^>]*>([^<]*)</g)].map((m) => m[1].replace(/&#x27;/g, "'"));

  test("receipts, stamps, ink and count-ups are where the brief maps them", () => {
    expect(html.problem).toMatch(/class="es-site-slip" data-gl="receipt"/);
    expect(html.strip).toMatch(/class="es-site-hstrip" data-gl="receipt"/);
    expect(html.receipt).toMatch(/class="es-site-receipt" data-gl="receipt"/);
    expect(readSource("app/site/HeroLive.tsx")).toContain('className="es-site-try" role="group" aria-labelledby="try-title" data-gl="receipt"');
    expect([...html.asks.matchAll(/data-gl="stamp">(GO AHEAD|NOT YET|NO ROOM)</g)].map((m) => m[1])).toEqual(["GO AHEAD", "NOT YET", "NO ROOM"]);
    expect([...html.get.matchAll(/data-ink="check"/g)]).toHaveLength(4);
    expect(html.problem).toContain('data-ink="underline">not an answer</span>');
    expect(html.asks).toContain('data-ink="circle">before</span>');
    const page = readSource("app/site/page.tsx");
    expect(page).toContain('className="es-site-d es-site-h1" data-gl="ink" data-ink="underline"');
    expect(page).toMatch(/data-ink="underline">\s*today\s*<\/span>/);
  });

  test("every count-up figure reads back exactly, so counting keeps its symbol, commas and decimals", () => {
    const all = [...counts(html.problem), ...counts(html.strip), ...counts(html.trick), ...counts(html.asks)];
    expect(all.length).toBeGreaterThanOrEqual(5 + 6 + 4 + 3);
    for (const t of all) {
      const fig = parseFigure(t);
      expect([t, fig && formatFigure(fig, fig.value)]).toEqual([t, t]);
      expect([t, fig && figureAt(fig, 1)]).toEqual([t, t]);
    }
    // the band's figures are the lib's
    expect(counts(html.trick)).toEqual(["55,000", "17,000", "24,516", "20", formatINR(EXAMPLE_AFTER)]);
  });
});

describe("landing GL: count formatting", () => {
  test("prefixes, Indian and western grouping, decimals", () => {
    expect(parseFigure("- ₹ 17,000")).toEqual({ prefix: "- ₹ ", suffix: "", value: 17000, decimals: 0, grouping: "indian" });
    expect(parseFigure("₹3,200")).toMatchObject({ prefix: "₹", value: 3200 });
    expect(parseFigure("1,23,456.50")).toMatchObject({ value: 123456.5, decimals: 2, grouping: "indian" });
    expect(parseFigure("1,234,567")).toMatchObject({ value: 1234567, grouping: "western" });
    expect(parseFigure("20")).toMatchObject({ value: 20, grouping: "none" });
    expect(parseFigure("EMI")).toBeNull();
    const inr = parseFigure("₹ 1,00,000")!;
    expect(formatFigure(inr, 12345678)).toBe("₹ 1,23,45,678");
    expect(formatFigure(inr, 0)).toBe("₹ 0");
    expect(formatFigure(parseFigure("$1,234,567.00")!, 1234.5)).toBe("$1,234.50");
    expect(formatFigure(parseFigure("12.5%")!, 3.25)).toBe("3.3%");
  });

  test("the count runs from 0 to the figure, never past it, and agrees with formatINR on the way", () => {
    const fig = parseFigure(formatINR(EXAMPLE.income))!;
    expect(figureAt(fig, 0)).toBe("0");
    expect(figureAt(fig, 1)).toBe("55,000");
    expect(figureAt(fig, 2)).toBe("55,000");
    for (const k of [0.1, 0.33, 0.5, 0.9]) expect(figureAt(fig, k)).toBe(formatINR(Math.round(EXAMPLE.income * k)));
  });
});

describe("landing GL: stamps and receipts", () => {
  test("stamps land from 2.2x and transparent on back.out(2), one after another, the ripple at impact", () => {
    expect(STAMP_FROM).toEqual({ scale: 2.2, opacity: 0 });
    expect(STAMP_EASE).toBe("back.out(2)");
    const t = [0, 1, 2].map(stampTiming);
    for (let i = 0; i < 3; i++) {
      expect(t[i].impact).toBeGreaterThan(t[i].delay);
      expect(t[i].impact).toBeLessThan(t[i].delay + t[i].duration);
      expect(Math.abs(t[i].tilt)).toBeLessThanOrEqual(10);
      if (i) expect(t[i].delay).toBeGreaterThan(t[i - 1].delay);
    }
    expect(Math.sign(t[0].tilt)).not.toBe(Math.sign(t[1].tilt));
  });

  test("receipts feed down out of a slot on power2.out", () => {
    expect(RECEIPT_FROM).toEqual({ clipPath: "inset(0 0 100% 0)", y: -18 });
    expect(RECEIPT_TO).toMatchObject({ clipPath: "inset(0 0 0% 0)", y: 0, ease: "power2.out" });
    expect(startsInView(100, 800)).toBe(true);
    expect(startsInView(900, 800)).toBe(false);
  });
});

describe("landing GL: ink strokes", () => {
  test("seeded: the same element always gets the same stroke", () => {
    expect(inkPath("underline", 200, 14, 7)).toBe(inkPath("underline", 200, 14, 7));
    expect(inkPath("underline", 200, 14, 7)).not.toBe(inkPath("underline", 200, 14, 8));
    expect(seedOf("today")).toBe(seedOf("today"));
    const r = rng(1);
    const xs = Array.from({ length: 50 }, r);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  test.each(["underline", "circle", "check"] as const)("a %s is one path, numbers only, near its box", (kind) => {
    const [w, h] = kind === "check" ? [18, 18] : [240, 40];
    const d = inkPath(kind, w, h, 42);
    expect(d).toMatch(/^M[\d.-]+ [\d.-]+( [QL][\d. -]+)+$/);
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(nums.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < nums.length; i += 2) {
      expect(nums[i]).toBeGreaterThanOrEqual(-w * 0.15);
      expect(nums[i]).toBeLessThanOrEqual(w * 1.15);
      expect(nums[i + 1]).toBeGreaterThanOrEqual(-h * 0.2);
      expect(nums[i + 1]).toBeLessThanOrEqual(h * 1.2);
    }
  });

  test("the box: under the last line, around all lines, or just after the text", () => {
    const host = { left: 100, top: 1000, right: 900, bottom: 1200, width: 800, height: 200 };
    const l1 = { left: 120, top: 1010, right: 600, bottom: 1060, width: 480, height: 50 };
    const l2 = { left: 120, top: 1060, right: 400, bottom: 1110, width: 280, height: 50 };
    const u = inkBox("underline", [l1, l2], host)!;
    expect(u.left).toBe(17);
    expect(u.width).toBe(286);
    expect(u.top).toBeGreaterThan(l2.top - host.top);
    const c = inkBox("circle", [l1, l2], host)!;
    expect(c.left).toBeLessThan(20);
    expect(c.left + c.width).toBeGreaterThan(500);
    const k = inkBox("check", [l2], host)!;
    expect(k.left).toBe(305);
    expect(inkBox("underline", [], host)).toBeNull();
  });
});

describe("landing GL: the paper shader", () => {
  const lum = (rgb: readonly number[]) => {
    const c = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const ratio = (a: readonly number[], b: readonly number[]) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  test("the base is exactly the paper token, and the uniforms the brief names are there", () => {
    expect(PAPER_RGB).toEqual(hex("#eeeae1"));
    for (const u of ["uGrainIntensity", "uMouse", "uScrollProgress", "uPulse", "uWash", "uShadeFloor"]) expect(PAPER_FRAG).toMatch(new RegExp(`uniform \\w+ ${u}(\\[\\d+\\])?;`));
    expect(PAPER_FRAG).toContain("gl_FragColor = vec4(clamp(col, floorC, ceilC), 1.0);");
    expect(PAPER_FRAG).toContain("vec3 floorC = uPaper * (1.0 - uShadeFloor);");
  });

  test("on the darkest paper the shader can draw, text still meets the contract: 4.5:1 text, 3:1 borders and accent", () => {
    const dark = darkestPaper(PAPER_DEFAULTS.shadeFloor);
    for (const ink of ["#16150f", "#3f3c34", "#5b574d", "#8b4a34"]) expect([ink, ratio(dark, hex(ink)) >= 4.5]).toEqual([ink, true]);
    for (const line of ["#8a8374", "#b5654a"]) expect([line, ratio(dark, hex(line)) >= 3]).toEqual([line, true]);
    // even a caller asking for more darkness is clamped to the safe floor
    expect(darkestPaper(0.5)).toEqual(darkestPaper(MAX_SHADE_FLOOR));
    // and the surface veil over the darkest paper is lighter still
    const veil = hex("#f7f4ec").map((s, i) => s * 0.82 + dark[i] * 0.18);
    expect(lum(veil)).toBeGreaterThan(lum(dark));
  });

  test("uniforms are clamped; DPR is at most 2, 1.5 on small phones, 1 when slow", () => {
    expect(clampUniforms({ grainIntensity: 3, mouse: [-5, 5], scrollProgress: 2, washStrength: -1, shadeFloor: 1, lightCeil: 1 })).toEqual({
      grainIntensity: 1,
      mouse: [-1, 1],
      scrollProgress: 1,
      washStrength: 0,
      shadeFloor: MAX_SHADE_FLOOR,
      lightCeil: 0.03,
    });
    expect(clampUniforms({ grainIntensity: NaN, mouse: [0, 0], scrollProgress: 0.5, washStrength: 1, shadeFloor: 0.01, lightCeil: 0 }).grainIntensity).toBe(0);
    expect(pickDpr(3, 1440)).toBe(2);
    expect(pickDpr(3, 390)).toBe(1.5);
    expect(pickDpr(1, 390)).toBe(1);
    expect(pickDpr(3, 1440, true)).toBe(1);
    expect(pickDpr(NaN, 1440)).toBe(1);
  });

  test("the light tilt and the ripple stay small and end", () => {
    expect(tiltFromPointer(0, 0, 1000, 800)).toEqual([-1, 1]);
    expect(tiltFromPointer(500, 400, 1000, 800)).toEqual([0, 0]);
    for (const p of [0, 0.25, 0.5, 1]) {
      const [x, y] = tiltFromScroll(p);
      expect(Math.abs(x)).toBeLessThanOrEqual(0.22);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.12);
    }
    expect(pulseEnvelope(0)).toBe(1);
    expect(pulseEnvelope(0.5)).toBeLessThan(0.5);
    expect(pulseEnvelope(5)).toBe(0);
    expect(pulseEnvelope(-1)).toBe(0);
  });
});

describe("landing GL: the 3D phone", () => {
  test("its screen is the HTML phone's size, and it draws only words read from the page", () => {
    expect(SCREEN).toMatchObject({ w: 276, h: 596 });
    const screens = stripComments(gl["phoneScreens.ts"]);
    expect(screens).toContain("readHeroScreen");
    expect(screens).toContain("readStoryText");
    // no figure of its own: every number is from the page or storyFrame (landing.ts)
    expect(screens).not.toMatch(/["'`][^"'`]*\d,\d{3}[^"'`]*["'`]/);
    expect(screens).toContain("formatINR(fr.num)");
  });

  test("no maker's logo or wordmark on the generic phone", () => {
    const phone = stripComments(gl["phoneScene.ts"]);
    expect(phone).not.toMatch(/apple|iphone|logo/i);
  });

  test("the story scrub runs the example: 1,774 down to 1,225, and the screen redraws only on change", () => {
    expect(storyFrame(0).num).toBe(EXAMPLE_BEFORE);
    expect(storyFrame(1).num).toBe(EXAMPLE_AFTER);
    expect(storyFrame(1).x).toBe(-552);
    expect(storyKey(storyFrame(0.5))).toBe(storyKey(storyFrame(0.5)));
    expect(storyKey(storyFrame(0.1))).not.toBe(storyKey(storyFrame(0.9)));
    // the still HTML phone shows the finished frame
    expect(renderToStaticMarkup(createElement(Story))).toContain(`data-num="">${formatINR(storyFrame(1).num)}`);
  });
});

describe("landing GL: browsers, phones and iPads", () => {
  const fakeWin = (ric: boolean) => {
    const log: string[] = [];
    let next = 0;
    return {
      log,
      win: {
        ...(ric
          ? {
              requestIdleCallback: (_cb: () => void, o?: { timeout: number }) => (log.push(`ric ${o?.timeout}`), ++next),
              cancelIdleCallback: (id: number) => void log.push(`cancelIdle ${id}`),
            }
          : {}),
        setTimeout: (_cb: () => void, ms: number) => (log.push(`timeout ${ms}`), ++next + 100),
        clearTimeout: (id: number) => void log.push(`clear ${id}`),
      },
    };
  };

  test("idle: requestIdleCallback where there is one, a timeout where not (Safari), and the right cancel for each", () => {
    const a = fakeWin(true);
    scheduleIdle(a.win, () => {}, 1200)();
    expect(a.log).toEqual(["ric 1200", "cancelIdle 1"]);
    const b = fakeWin(false);
    scheduleIdle(b.win, () => {}, 1200)();
    expect(b.log).toEqual(["timeout 120", "clear 101"]);
    // and it really runs the callback without requestIdleCallback
    jest.useFakeTimers();
    const ran = jest.fn();
    scheduleIdle({ setTimeout: (cb, ms) => Number(globalThis.setTimeout(cb, ms)), clearTimeout: (id) => globalThis.clearTimeout(id) }, ran);
    jest.advanceTimersByTime(200);
    expect(ran).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  test("WebGL: three.js only on WebGL2; WebGL1 (Safari 14) and none keep the CSS paper; a throwing getContext is none", () => {
    const doc = (ok: string[], boom = false) => ({
      createElement: () => ({
        getContext: (id: string) => {
          if (boom) throw new Error("blocked");
          return ok.includes(id) ? {} : null;
        },
      }),
    });
    expect(glSupport(doc(["webgl2", "webgl"]))).toBe("webgl2");
    expect(glSupport(doc(["webgl"]))).toBe("webgl1");
    expect(glSupport(doc(["experimental-webgl"]))).toBe("webgl1");
    expect(glSupport(doc([]))).toBe("none");
    expect(glSupport(doc(["webgl2"], true))).toBe("none");
    expect([canUseThree("webgl2"), canUseThree("webgl1"), canUseThree("none")]).toEqual([true, false, false]);
    // the loader skips three.js altogether, and each scene checks again
    expect(stripComments(gl["PaperGL.tsx"])).toContain("canUseThree(glSupport(document))");
    expect(stripComments(gl["phoneScene.ts"])).toContain("if (!canUseThree(glSupport(doc))) return null;");
    expect(stripComments(gl["paperScene.ts"])).toContain("return canUseThree(glSupport(doc));");
  });

  test("resize: the mobile address bar (height only, under the slack) does not rebuild the canvas; turning the device does", () => {
    const at = { w: 390, h: 664 };
    expect(significantResize(at, { w: 390, h: 664 + TOOLBAR_SLACK - 1 }, false)).toBe(false);
    expect(significantResize(at, { w: 390, h: 664 - 80 }, false)).toBe(false);
    expect(significantResize(at, { w: 390, h: 664 + TOOLBAR_SLACK }, false)).toBe(true);
    expect(significantResize(at, { w: 844, h: 340 }, false)).toBe(true);
    // a desktop window resized by a pixel is a real resize
    expect(significantResize({ w: 1280, h: 720 }, { w: 1280, h: 719 }, true)).toBe(true);
    const paper = stripComments(gl["paperScene.ts"]);
    expect(paper).toContain("significantResize(size, { w, h }, fine)");
    expect(paper).toContain("canvas.clientHeight || win.innerHeight");
  });

  test("the story pins only when wide and tall enough: phones held sideways and short windows stack", () => {
    expect(storyPinned(1133, 744)).toBe(true); // iPad mini, landscape
    expect(storyPinned(1280, 720)).toBe(true);
    expect(storyPinned(932, 430)).toBe(false); // a big phone, sideways
    expect(storyPinned(844, 390)).toBe(false);
    expect(storyPinned(820, 1180)).toBe(false); // iPad Air, portrait: narrow
    expect(storyPinned(1032, 1376)).toBe(true); // iPad Pro 13, portrait
    expect(STORY_PINNED).toBe("(min-width: 901px) and (min-height: 560px)");
    expect(STORY_STACKED).toBe("(max-width: 900px), (max-height: 559px)");
  });

  test("the cheaper paper on touch devices and when slow; highp only where the GPU has it", () => {
    expect([paperLite(true, false), paperLite(false, false), paperLite(true, true)]).toEqual([false, true, true]);
    expect(PAPER_FRAG).toMatch(/#ifdef GL_FRAGMENT_PRECISION_HIGH\s+precision highp float;\s+#else\s+precision mediump float;\s+#endif/);
    expect(PAPER_FRAG).toMatch(/#ifdef PAPER_LITE\s+#define OCTAVES 2\s+#else\s+#define OCTAVES 4/);
    expect(PAPER_FRAG).toContain("for (int i = 0; i < OCTAVES; i++)");
    const paper = stripComments(gl["paperScene.ts"]);
    expect(paper).toContain("setLite(paperLite(fine, false));");
    expect(paper).toContain("SLOW_FRAME_MS");
  });

  test("receipts without clip-path slide and fade in instead; with it, the slot as before", () => {
    expect(receiptTween(true).from).toEqual(RECEIPT_FROM);
    expect(receiptTween(true).to).toMatchObject({ ...RECEIPT_TO, clearProps: "clipPath,transform" });
    expect(receiptTween(false).from).toEqual(RECEIPT_FROM_NOCLIP);
    expect(receiptTween(false).from).not.toHaveProperty("clipPath");
    expect(receiptTween(false).to).toMatchObject({ opacity: 1, y: 0, clearProps: "opacity,transform" });
    const fx = stripComments(gl["fx.ts"]);
    expect(fx).toContain('win.CSS.supports("-webkit-clip-path", "inset(0 0 0 0)")');
    expect(fx).toContain("ScrollTrigger.config({ ignoreMobileResize: true });");
    expect(fx).toContain('win.addEventListener("orientationchange", onTurn, { passive: true });');
    expect(fx).toContain('win.removeEventListener("orientationchange", onTurn);');
  });

  test("site.css: every new feature has its fallback first or an @supports guard", () => {
    const code = stripComments(css);
    // never a viewport height on its own: vh first, then the dynamic/small/large unit
    expect(code).toMatch(/min-height: 100vh;\s*min-height: 100dvh;/);
    expect(code).toMatch(/height: 100vh;\s*height: 100lvh;/);
    expect(code).toMatch(/top: 60px;\s*top: clamp\(16px, 8vh, 60px\);\s*top: clamp\(16px, 8svh, 60px\);/);
    for (const m of code.matchAll(/:\s*[^;]*\b100[dsl]vh/g)) expect(code.slice(Math.max(0, m.index! - 60), m.index)).toMatch(/100vh;\s*[a-z-]+$/);
    // :has() has a fallback through the root layout's data-surface
    expect(code).toMatch(/html\[data-surface="site"\],\s*html\[data-surface="site"\] body \{\s*background: #eeeae1;/);
    expect(readSource("app/layout.tsx")).toContain("data-surface={landing ? LANDING_SURFACE : undefined}");
    // overflow: clip (Safari 16+): the body clips sideways instead, keeping sticky
    expect(code).toMatch(/@supports not \(overflow: clip\) \{\s*html\[data-surface="site"\] body \{\s*overflow-x: hidden;/);
    // color-mix (Safari 16.2+, Firefox 113+): an rgba veil
    expect(code).toMatch(/@supports not \(background: color-mix\(in srgb, red 50%, transparent\)\) \{[^@]*background: rgba\(247, 244, 236, 0\.82\);/);
    expect(code).toContain("-webkit-text-size-adjust: 100%;");
    expect(code).toMatch(/width: -moz-fit-content;\s*width: fit-content;/);
    expect(code).toContain("touch-action: manipulation;");
    expect(code).toContain("env(safe-area-inset-left, 0px)");
    // no inset shorthand (Safari 14.0), no backdrop-filter, no unguarded :has() beyond the fallback pair
    expect(code).not.toMatch(/\binset:/);
    expect(code).not.toMatch(/backdrop-filter/);
  });

  test("site.css: the pinned phone fits short screens, and the 3D phone follows its scale", () => {
    const code = stripComments(css);
    expect(code).toMatch(/\.es-site-stk \{[^}]*height: 660px;\s*height: calc\(620px \* var\(--s-k, 1\) \+ 40px\);/);
    expect(code).toMatch(/\.es-site-persp \{[^}]*transform: scale\(var\(--s-k, 1\)\);/);
    const steps = [...code.matchAll(/@media \(max-height: (\d+)px\) \{\s*\.es-site \{\s*--s-k: ([\d.]+);/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(steps.length).toBeGreaterThanOrEqual(5);
    // the phone and its box fit under the sticky top at every step's tallest height... and the steps shrink as the screen does
    for (const [h, k] of steps) {
      const top = Math.min(60, Math.max(16, h * 0.08));
      expect([h, top + 620 * k + 40 <= h]).toEqual([h, true]);
    }
    for (let i = 1; i < steps.length; i++) expect(steps[i][1]).toBeLessThan(steps[i - 1][1]);
    expect(stripComments(gl["phoneScene.ts"])).toContain('getPropertyValue("--s-k")');
  });
});
