/// <reference types="jest" />
/**
 * The public landing page (src/app/site) and how it is reached.
 *
 *   - honest: no store badges, testimonials, ad claims or made-up user counts;
 *   - links to the privacy policy, the terms and the contact address;
 *   - "Open the app" goes to NEXT_PUBLIC_APP_URL (else "/");
 *   - the bare-domain rewrite happens only when NEXT_PUBLIC_LANDING_HOST is set;
 *   - no app providers, shell, Dexie or auth anywhere in the landing route,
 *     and the root layout leaves its providers out for landing requests;
 *   - motion is optional: reduced motion, no WebGL and no script all get a
 *     still, complete page; all motion is GSAP + WebGL, loaded on demand
 *     (src/app/site/gl, pinned further in landingGl.contract.test.ts).
 */
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { readSource, stripComments } from "./helpers/contractAssertions";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DayWithIt, HeroStrip, MonthReceiptDemo, OfflineArt, Problem, WhatYouGet } from "@/app/site/Extras";
import { Story } from "@/app/site/Story";
import { Trick } from "@/app/site/Trick";
import {
  EXAMPLE,
  EXAMPLE_AFTER,
  EXAMPLE_BEFORE,
  EXAMPLE_DAYS_LEFT,
  EXAMPLE_FIXED,
  EXAMPLE_NET,
  EXAMPLE_REST,
  EXAMPLE_REST_AFTER,
  EXAMPLE_USED_BEFORE,
  startFigures,
  TRY,
  LANDING_PATH,
  SURFACE_HEADER,
  PLACEHOLDER_APP_URL,
  appBase,
  appHost,
  appHref,
  dailyFigure,
  formatINR,
  landingCanonical,
  landingHosts,
  normaliseHost,
  shouldRewriteToLanding,
  usingPlaceholderApp,
} from "@/lib/landing";
import { startShare } from "@/lib/onboarding";
import { clamp, smooth, storyFrame } from "@/app/site/gl/storyFrame";

const FILES = [
  "app/site/page.tsx",
  "app/site/layout.tsx",
  "app/site/HeroLive.tsx",
  "app/site/Trick.tsx",
  "app/site/Story.tsx",
  "app/site/Extras.tsx",
  "app/site/Mark.tsx",
  "app/site/gl/PaperGL.tsx",
  "app/site/gl/fx.ts",
  "app/site/gl/fxMath.ts",
  "app/site/gl/ink.ts",
  "app/site/gl/paperScene.ts",
  "app/site/gl/paperShader.ts",
  "app/site/gl/phoneScene.ts",
  "app/site/gl/phoneScreens.ts",
  "app/site/gl/storyFrame.ts",
];
const sources = Object.fromEntries(FILES.map((f) => [f, readSource(f)]));
const all = Object.values(sources).join("\n");
/** What a visitor can read: the code, without the comments that explain the rules. */
const shown = stripComments(all);
const page = sources["app/site/page.tsx"];
const css = readSource("app/site/site.css");

describe("landing page: honest copy", () => {
  test.each(["App Store", "Google Play", "no ads", "No ads", "testimonial", "Testimonial", "trusted by", "Trusted by"])(
    "never says %s",
    (banned) => {
      expect(shown).not.toContain(banned);
    },
  );

  test("no made-up numbers of users, downloads, ratings or stars", () => {
    expect(shown).not.toMatch(/\b\d[\d,.]*\s*(k\+|\+)?\s*(users|downloads|people use|reviews)\b/i);
    expect(shown).not.toMatch(/★|\bratings?\b|\bstars?\b/i);
  });

  test("the hero says what it is", () => {
    expect(page).toContain("What can you spend today?");
    expect(page).toContain("worked out in the open");
  });

  test("price and advice are worded briefly, and nothing claims more than the app does", () => {
    expect(all).toContain("No. The daily number is an estimate from the figures you give it.");
    expect(all).toContain('{ q: "What does it cost?", a: "Free." }');
    expect(all).toContain("It does not connect to your bank.");
    expect(all).not.toContain("Where is my data?");
  });

  test("what it keeps and never touches matches the privacy policy", () => {
    const privacy = readSource("app/privacy/page.tsx").toLowerCase();
    const extras = sources["app/site/Extras.tsx"].toLowerCase();
    for (const line of ["bank login, card number, upi pin or otp", "advertising or cross-site tracking tools"]) {
      expect(privacy).toContain(line);
      expect(extras).toContain(line);
    }
    expect(privacy).toContain("sms or email");
    expect(extras).toContain("your sms or your email");
    expect(privacy).toContain("we do not sell your data");
    expect(privacy).toContain("a scrambled (hashed) version");
    expect(extras).toContain("your email and a hashed password");
  });

  test("the privacy line sits under Your data, and the removed sections are gone", () => {
    const extras = sources["app/site/Extras.tsx"];
    expect(extras.indexOf("YOUR DATA")).toBeLessThan(extras.indexOf("It does not connect to your bank."));
    expect(all).not.toMatch(/Offline first|OFFLINE FIRST|DELIBERATELY SMALL|Deliberately small/);
  });

  test("Should I? uses the app's three verdict stamps", () => {
    const wishlist = readSource("lib/wishlist.ts");
    const extras = sources["app/site/Extras.tsx"];
    for (const stamp of ["GO AHEAD", "NOT YET", "NO ROOM"]) {
      expect(wishlist).toContain(`stamp: "${stamp}"`);
      expect(extras).toContain(`stamp: "${stamp}"`);
    }
    expect(extras).toContain("The items below are");
  });

  test("illustrations and example figures are labelled as such", () => {
    expect(all).toContain("DECEMBER · EXAMPLE");
    expect(all).toContain("An example month is shown.");
    expect(all).toContain("The items below are");
    expect(all).toContain("THE 12TH OF DECEMBER");
    expect(all).not.toMatch(/<img\b/);
  });

  test("phones and tablets only: no laptop or desktop in the copy", () => {
    expect(shown).not.toMatch(/\blaptop|\bdesktop|\bcomputer/i);
    expect(shown).toContain("phone or tablet");
  });

  test("a spend is shared over the days left, as the app works it; nothing promises a morning notification", () => {
    const html = [DayWithIt, Story, WhatYouGet].map((C) => renderToStaticMarkup(createElement(C))).join("");
    expect(html).toContain("shared over the days left");
    expect(html).toContain("What you overspend today is shared over the days left.");
    expect(html).toContain("One number for today");
    for (const untrue of ["left for the day", "does not follow you", "starts fresh", "starts clean", "every morning", "off today&#x27;s number"]) expect(html).not.toContain(untrue);
    expect(shown).not.toMatch(/left for the day|does not follow you|starts fresh|every morning/);
  });

  test("no emoji", () => {
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("landing page: links", () => {
  test("privacy, terms and the contact email are linked", () => {
    expect(page).toContain('appHref("/privacy")');
    expect(page).toContain('appHref("/terms")');
    expect(page).toContain("href={PRIVACY}");
    expect(page).toContain("href={TERMS}");
    expect(page).toContain("mailto:${LEGAL.email}");
  });

  test("Open the app goes to NEXT_PUBLIC_APP_URL, falling back to the placeholder address", () => {
    expect(page).toContain('const APP = appHref("/", appBase())');
    expect(page).toContain("href={APP}");
    expect(appBase("")).toBe(PLACEHOLDER_APP_URL);
    expect(appBase(undefined)).toBe("https://app.expenstream.example");
    expect(appBase("https://app.example.com/")).toBe("https://app.example.com");
    expect(appHref("/", appBase(""))).toBe("https://app.expenstream.example/");
    expect(appHref("/", appBase("https://app.example.com"))).toBe("https://app.example.com/");
    expect(appHref("/", "")).toBe("/");
    expect(appHref("/privacy", "https://app.example.com")).toBe("https://app.example.com/privacy");
    expect(readSource("lib/landing.ts")).toContain("process.env.NEXT_PUBLIC_APP_URL");
  });

  test("the install section prints the app's host, tagged PLACEHOLDER ADDRESS only while the fallback is used", () => {
    expect(usingPlaceholderApp("")).toBe(true);
    expect(usingPlaceholderApp(undefined)).toBe(true);
    expect(usingPlaceholderApp("  ")).toBe(true);
    expect(usingPlaceholderApp("https://app.example.com")).toBe(false);
    expect(appHost("")).toBe("app.expenstream.example");
    expect(appHost("https://App.Example.com:8443/x")).toBe("app.example.com");
    expect(page).toContain("{appHost()}");
    expect(page).toContain("{placeholder && <span");
    expect(page).toContain("PLACEHOLDER ADDRESS");
    expect(page).toContain("Installed, it opens straight to today&apos;s number and works with no signal.");
  });

  test("the nav's Privacy link goes to the data section, and the buttons are all one address", () => {
    expect(page).toMatch(/href="#keeps">\s*Privacy/);
    expect(sources["app/site/Extras.tsx"]).toContain('id="keeps"');
    expect(page).toMatch(/aria-label="Main"/);
    expect([...page.matchAll(/<OpenApp size=/g)].length).toBeGreaterThanOrEqual(3);
  });

  test("landmarks: banner, navigation, main and contentinfo", () => {
    expect(page).toContain("<header");
    expect(page).toContain("<nav");
    expect(page).toContain('<main id="main">');
    expect(page).toContain("<footer");
  });

  test("links out are plain anchors, so leaving is a full load into the app shell", () => {
    expect(stripComments(all)).not.toContain("next/link");
  });

  test("the canonical address comes from the environment", () => {
    expect(page).toContain("alternates: { canonical: CANONICAL }");
    expect(landingCanonical("example.com,www.example.com", "https://app.example.com")).toBe("https://example.com/");
    expect(landingCanonical(undefined, "https://app.example.com/")).toBe("https://app.example.com/site");
    expect(readSource("app/sitemap.ts")).toContain("landingCanonical()");
  });

  test("the landing page offers no install of itself (the app installs from its own address)", () => {
    expect(page).toContain("manifest: null");
    expect(page).toContain("appleWebApp: null");
  });
});

describe("landing page: the mark", () => {
  test("is the app's own month ring, at the icon's geometry", () => {
    const mark = sources["app/site/Mark.tsx"];
    expect(mark).toContain('aria-label="ExpenStream mark"');
    expect(mark).toContain('d="M15.62 66.18 A38 38 0 0 1 50 12"');
    expect(mark).toContain('strokeDasharray="0.01 19"');
    expect(mark).toContain('d="M50 12 A38 38 0 1 1 15.62 66.18"');
    expect(mark).toContain("cx={15.62} cy={66.18} r={11}");
    // Same ring as the app: r 38, stroke 10, dot r 11.
    expect(readSource("components/paper/MonthRing.tsx")).toContain("export const RING = { cx: 50, cy: 50, r: 38, stroke: 10, dotR: 11 } as const;");
  });

  test("in the header at 32px, the footer at 24px, and the real app icon at 72px by the install steps", () => {
    expect(page).toContain("<Mark size={32} />");
    expect(page).toContain("<Mark size={24} />");
    expect(page).toContain("<AppIcon size={72} />");
  });

  test("the install tile is the real icon, geometry and colours from public/icons/icon.svg", () => {
    const icon = fs.readFileSync(path.join(process.cwd(), "public/icons/icon.svg"), "utf8");
    const mark = sources["app/site/Mark.tsx"];
    for (const needle of ["26.47 61.07", "A26 26 0 0 1 50.00 24.00", "0.01 14.25", "rx=\"22.4\"", "#f8f6f1", "#16150f"]) {
      expect(icon).toContain(needle);
      expect(mark).toContain(needle);
    }
    expect(icon).toContain('r="8"');
    expect(mark).toContain('r="8"');
    expect(icon).toContain('stroke-width="4.50"');
    expect(mark).toContain('strokeWidth="4.50"');
  });

  test("favicons and the share image are the app's, inherited from the root layout", () => {
    expect(page).not.toMatch(/\bicons:/);
    expect(readSource("app/layout.tsx")).toContain('{ url: "/icons/icon.svg?v=');
  });
});

describe("landing page: routing", () => {
  test("no rewrite at all unless NEXT_PUBLIC_LANDING_HOST is set", () => {
    expect(landingHosts(undefined)).toEqual([]);
    expect(landingHosts("")).toEqual([]);
    expect(shouldRewriteToLanding("example.com", "/", undefined, "https://app.example.com")).toBe(false);
    expect(shouldRewriteToLanding("localhost", "/", "", undefined)).toBe(false);
  });

  test("only / on a configured landing host is rewritten", () => {
    const hosts = "Example.com, www.example.com";
    const app = "https://app.example.com";
    expect(shouldRewriteToLanding("example.com", "/", hosts, app)).toBe(true);
    expect(shouldRewriteToLanding("www.example.com", "/", hosts, app)).toBe(true);
    expect(shouldRewriteToLanding("example.com", "/privacy", hosts, app)).toBe(false);
    expect(shouldRewriteToLanding("app.example.com", "/", hosts, app)).toBe(false);
    expect(shouldRewriteToLanding("my-branch-abc.vercel.app", "/", hosts, app)).toBe(false);
    expect(shouldRewriteToLanding(null, "/", hosts, app)).toBe(false);
  });

  test("never hides the app behind its own landing page", () => {
    expect(shouldRewriteToLanding("example.com", "/", "example.com", "https://example.com")).toBe(false);
  });

  test("hosts are compared without scheme, port or case", () => {
    expect(normaliseHost("HTTPS://Example.com:443/x")).toBe("example.com");
    expect(landingHosts("https://example.com/, WWW.example.com")).toEqual(["example.com", "www.example.com"]);
  });

  test("the proxy rewrites through the helper, and marks landing requests itself", () => {
    const proxy = stripComments(readSource("proxy.ts"));
    expect(proxy).toContain("shouldRewriteToLanding(req.nextUrl.hostname, pathname)");
    expect(proxy).toContain("NextResponse.rewrite(new URL(LANDING_PATH, req.url), { request: { headers } })");
    expect(proxy).toContain("headers.delete(SURFACE_HEADER)");
    expect(LANDING_PATH).toBe("/site");
  });

  test("with no landing host, / is untouched and keeps its CSP", async () => {
    const { proxy } = await import("@/proxy");
    const res = proxy(new NextRequest("http://example.com/"));
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    expect(res.headers.get("Content-Security-Policy")).toContain("'nonce-");
  });

  test("with a landing host set, / there shows /site and the app's own host is untouched", async () => {
    const { proxy } = await import("@/proxy");
    const saved = { host: process.env.NEXT_PUBLIC_LANDING_HOST, app: process.env.NEXT_PUBLIC_APP_URL };
    process.env.NEXT_PUBLIC_LANDING_HOST = "example.com";
    process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
    try {
      const bare = proxy(new NextRequest("https://example.com/"));
      expect(bare.headers.get("x-middleware-rewrite")).toBe("https://example.com/site");
      expect(bare.headers.get(`x-middleware-request-${SURFACE_HEADER}`)).toBe("site");
      expect(bare.headers.get("Content-Security-Policy")).toContain("'nonce-");
      const app = proxy(new NextRequest("https://app.example.com/"));
      expect(app.headers.get("x-middleware-rewrite")).toBeNull();
      const other = proxy(new NextRequest("https://example.com/analytics"));
      expect(other.headers.get("x-middleware-rewrite")).toBeNull();
    } finally {
      if (saved.host === undefined) delete process.env.NEXT_PUBLIC_LANDING_HOST;
      else process.env.NEXT_PUBLIC_LANDING_HOST = saved.host;
      if (saved.app === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = saved.app;
    }
  });

  test("a client cannot claim to be the landing page", async () => {
    const { proxy } = await import("@/proxy");
    const res = proxy(new NextRequest("http://localhost/", { headers: { [SURFACE_HEADER]: "site" } }));
    expect(res.headers.get(`x-middleware-request-${SURFACE_HEADER}`)).toBeNull();
    const site = proxy(new NextRequest("http://localhost/site"));
    expect(site.headers.get(`x-middleware-request-${SURFACE_HEADER}`)).toBe("site");
  });
});

describe("landing page: no app inside", () => {
  test("the landing layout imports no providers and no app code", () => {
    const layout = stripComments(sources["app/site/layout.tsx"]);
    const imports = layout.match(/^import .*$/gm) ?? [];
    expect(imports).toEqual(['import "./site.css";']);
  });

  test("nothing in the landing route reaches for providers, the shell, Dexie, auth or sync", () => {
    const code = stripComments(all);
    for (const banned of ["Provider", "AppShell", "dexie", "@/lib/db", "useAuth", "syncEngine", "@/hooks/", "@/stores/"]) {
      expect(code).not.toContain(banned);
    }
    // Nothing from the app's components at all.
    expect([...code.matchAll(/["']@\/components\/[^"']+["']/g)]).toEqual([]);
  });

  test("only the hero and the GL loader are client components, and the page itself is a server component", () => {
    for (const [file, src] of Object.entries(sources)) {
      const isClient = /^\s*["']use client["']/.test(src);
      expect([file, isClient]).toEqual([file, file === "app/site/HeroLive.tsx" || file === "app/site/gl/PaperGL.tsx"]);
    }
  });

  test("the root layout leaves providers, the service worker and install prompt out for landing requests", () => {
    const root = stripComments(readSource("app/layout.tsx"));
    expect(root).toContain("const landing = requestHeaders.get(SURFACE_HEADER) === LANDING_SURFACE;");
    expect(root).toMatch(/\{landing \? \(\s*children\s*\) : \(\s*<>\s*<Providers>\{children\}<\/Providers>\s*<ServiceWorkerRegistration \/>/);
    expect(root).toContain("{!landing && (");
  });

  test("Sentry neither replays nor traces the landing page", () => {
    const client = readSource("instrumentation-client.ts");
    expect(client).toContain('document.documentElement.dataset.surface === "site"');
    expect(client).toContain("integrations: onLanding");
  });
});

describe("landing page: motion is optional", () => {
  test("site.css has no motion of its own: no keyframes, animations or transitions (GSAP does it all)", () => {
    const code = stripComments(css);
    expect(code).not.toMatch(/@keyframes|\banimation(-[a-z]+)?:|\btransition(-[a-z]+)?:/);
  });

  test("the old motion is gone: no siteMotion, rise-ins, month rail, card tilt or IntersectionObserver reveals", () => {
    expect(fs.existsSync(path.join(process.cwd(), "src/app/site/siteMotion.ts"))).toBe(false);
    const code = stripComments(all);
    for (const gone of ["siteMotion", "startSiteMotion", "es-rail", "data-h3d", "data-reveal", "data-waiting", "data-armed", "data-problem", "es-site-in1", "es-site-ln"]) {
      expect(code).not.toContain(gone);
      expect(stripComments(css)).not.toContain(gone);
    }
  });

  test("no permanent will-change", () => {
    expect(stripComments(css)).not.toMatch(/will-change/);
    expect(stripComments(all)).not.toMatch(/will-change/);
  });

  test("the CSS defaults are the finished still (last screen, level, rows in)", () => {
    expect(css).toMatch(/\.es-site-strip \{[^}]*translate3d\(-552px, 0, 0\)/);
    expect(css).toMatch(/\.es-site-phone \{[^}]*transform: rotateY\(-7deg\) rotateX\(3deg\);/);
  });

  test("no CSS scroll-driven animation (it flickered between steps)", () => {
    expect(css).not.toMatch(/animation-timeline|view-timeline|timeline-scope/);
  });

  test("no type below 11px", () => {
    const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });

  test("the sections hold no state; figures count in the DOM, never in React state", () => {
    for (const f of ["Trick.tsx", "Story.tsx", "Extras.tsx"]) expect(sources[`app/site/${f}`]).not.toMatch(/useState|useEffect|useReducer/);
    // the hero island has the two sliders as its only state
    expect([...sources["app/site/HeroLive.tsx"].matchAll(/useState/g)]).toHaveLength(3); // import + two
    expect(stripComments(sources["app/site/gl/fx.ts"])).toContain("el.textContent = figureAt(fig, state.k);");
  });

  test("reduced motion: the GL loader checks it, and the effects stand down", () => {
    expect(sources["app/site/gl/PaperGL.tsx"]).toContain('matchMedia("(prefers-reduced-motion: reduce)")');
    const fx = stripComments(sources["app/site/gl/fx.ts"]);
    expect(fx).toContain("if (!reduced) {");
    expect(fx).toContain("if (reduced || !still || !hero)");
  });

  test("the story's steps dim to .55 only above 900px (and 560px tall), by ScrollTrigger scrub", () => {
    const fx = sources["app/site/gl/fx.ts"];
    const frame = sources["app/site/gl/storyFrame.ts"];
    expect(frame).toContain("STORY_NARROW = 900");
    // pinned only when wide AND tall enough: a phone held sideways stacks (Browsers, phones and iPads)
    expect(frame).toContain("STORY_SHORT = 560");
    expect(frame).toContain("STORY_PINNED = `(min-width: ${STORY_NARROW + 1}px) and (min-height: ${STORY_SHORT}px)`");
    expect(fx).toContain("mm.add(STORY_PINNED,");
    expect(fx).toContain("mm.add(STORY_STACKED,");
    expect(css).toMatch(/@media \(min-width: 901px\) and \(max-height: 559px\) \{\s*\.es-site-stk \{\s*position: static;/);
    expect(fx).toContain("0.55");
    expect(fx).toContain("scrub: true");
    expect(css).toMatch(/@media \(max-width: 900px\) \{\s*\.es-site-stk \{\s*position: static;/);
  });
});

describe("landing page: the story phone follows the scroll", () => {
  test("smoothstep and clamp", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(smooth(0.2, 0.4, 0.1)).toBe(0);
    expect(smooth(0.2, 0.4, 0.5)).toBe(1);
    expect(smooth(0.2, 0.4, 0.3)).toBeCloseTo(0.5, 5);
  });

  test("the step in view changes at progress 0.33 and 0.66", () => {
    expect(storyFrame(0).step).toBe(1);
    expect(storyFrame(0.32).step).toBe(1);
    expect(storyFrame(0.33).step).toBe(2);
    expect(storyFrame(0.65).step).toBe(2);
    expect(storyFrame(0.66).step).toBe(3);
    expect(storyFrame(1).step).toBe(3);
  });

  test("the screens slide across at .27-.39 and .60-.72", () => {
    expect(storyFrame(0.2).x).toBe(0);
    expect(storyFrame(0.45).x).toBe(-276);
    expect(storyFrame(0.55).x).toBe(-276);
    expect(storyFrame(0.8).x).toBe(-552);
    expect(storyFrame(0.33).x).toBeLessThan(0);
    expect(storyFrame(0.33).x).toBeGreaterThan(-276);
  });

  test("the phone starts leaning and ends level; the number settles from 1,774 to 1,225", () => {
    expect(storyFrame(0)).toMatchObject({ rotY: -12, rotX: 4, typed: "", num: 1774, caret: 1 });
    expect(storyFrame(1)).toMatchObject({ rotY: -0, rotX: 0, typed: "55,000", num: 1225, caret: 0, rows: [1, 1, 1], note: 1 });
    expect(storyFrame(0.6).num).toBe(1774);
    expect(storyFrame(0.85).num).toBeLessThan(1774);
    expect(storyFrame(0.85).num).toBeGreaterThan(1225);
  });

  test("the finished frame equals the markup defaults (so reduced motion and narrow screens show the same still)", () => {
    const html = renderToStaticMarkup(createElement(Story));
    expect(html).toContain("55,000");
    expect(html).toContain('data-num="">1,225');
    expect(html).toContain("₹12,000 EMI and ₹5,000 SIP come off first. The rest is your number.");
    expect(html).not.toContain("came down from");
    expect(html).toContain("12,000");
    expect(html).toContain("5,000");
    expect(html).toContain("17,000");
    expect(html).not.toMatch(/2,750|1,900|(?<!\d)2,894|(?<!\d)2,000/);
  });

  test("how it works starts with the income question, as the app's sign-in screen asks it, and the steps are the new flow", () => {
    const html = renderToStaticMarkup(createElement(Story));
    expect(html).toContain("How much comes in each month?");
    expect(html).toContain("Say what comes in");
    expect(html).toContain("Add EMI, SIP and rent");
    expect(html).toContain("Show my number");
    expect(html).toContain("DECEMBER · DAY 12 OF 31");
    expect(html).toContain("₹1,774 A DAY · REST OF DECEMBER");
    expect(html).toContain("EMI, SIP AND RENT");
    expect(html).toContain("What goes out whatever happens?");
    for (const gone of ["What is left to live on", "STEP 1 OF 2", "Say what is left", "Show me my number", "Spoken for", "still to go out"]) expect(html).not.toContain(gone);
  });

});

describe("landing page: the design's palette and type", () => {
  const LIGHT = { paper: "#eeeae1", surface: "#f7f4ec", ink: "#16150f", ink2: "#3f3c34", ink3: "#5b574d", rule: "#cfc8ba", ruleStrong: "#8a8374", accent: "#b5654a", deep: "#8b4a34", dark: "#1d1b16" };
  const ON_DARK = "#eeeae1";
  const ON_DARK_2 = "#cfc8ba";
  const ON_DARK_ACCENT = "#e0906f";
  const TOKENS = [...new Set([...Object.values(LIGHT), ON_DARK, ON_DARK_2, ON_DARK_ACCENT])];
  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  /** The values a rule block declares for the tokens. */
  const declared = (selector: string) => {
    const block = css.match(new RegExp(`^${selector.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`, "m"))![1];
    return Object.fromEntries([...block.matchAll(/--s-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };

  test("site.css and the components use only the palette tokens (the app icon keeps its own two)", () => {
    const found = (src: string) => [...src.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase());
    for (const c of found(stripComments(css))) expect(TOKENS).toContain(c);
    for (const f of FILES.filter((x) => x !== "app/site/Mark.tsx")) for (const c of found(stripComments(sources[f]))) expect(TOKENS).toContain(c);
    for (const c of found(stripComments(sources["app/site/Mark.tsx"]))) expect([...TOKENS, "#f8f6f1"]).toContain(c);
  });

  test("one fixed palette: the tokens are declared once on .es-site and nothing depends on the theme", () => {
    const l = declared(".es-site");
    const names = { paper: "paper", surface: "surface", ink: "ink", ink2: "ink-2", ink3: "ink-3", rule: "rule", ruleStrong: "rule-strong", accent: "accent", deep: "deep", dark: "dark" } as const;
    for (const [k, n] of Object.entries(names)) expect(l[n]).toBe(LIGHT[k as keyof typeof LIGHT]);
    expect(l["on-dark"]).toBe(ON_DARK);
    expect(l["on-dark-2"]).toBe(ON_DARK_2);
    const noComments = stripComments(css);
    expect(noComments).not.toMatch(/\.dark\b|html\.dark|prefers-color-scheme|dark-edge/);
    expect(noComments).not.toMatch(/color-scheme:\s*dark/);
    // the ground behind the page, the overscroll area and the status bar are the hero's paper, in any theme
    expect(css).toMatch(/html:has\(\.es-site\),\s*html:has\(\.es-site\) body \{\s*background: #eeeae1;\s*color-scheme: light;/);
    expect(css).toMatch(/\.es-site \{[^}]*color-scheme: light;[^}]*background: #eeeae1;/);
    expect(sources["app/site/page.tsx"]).toMatch(/viewport: Viewport = \{ themeColor: "#eeeae1", colorScheme: "light" \}/);
    expect(sources["app/site/layout.tsx"]).not.toMatch(/dark when the root layout/);
    // the logo's dot outline is the ground token of the band it sits on (paper, on the light bands)
    expect(readSource("app/site/Mark.tsx")).toContain('ground = "var(--s-paper)"');
  });

  test("light bands: text is 4.5:1 on paper and surface, borders and accent 3:1", () => {
    for (const g of [LIGHT.paper, LIGHT.surface]) {
      for (const ink of [LIGHT.ink, LIGHT.ink2, LIGHT.ink3, LIGHT.deep]) expect(ratio(g, ink)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(g, LIGHT.ruleStrong)).toBeGreaterThanOrEqual(3);
      expect(ratio(g, LIGHT.accent)).toBeGreaterThanOrEqual(3);
    }
  });

  test("dark bands: text 4.5:1, hairlines 3:1, the accent only for large figures, the lighter accent for small text", () => {
    const D = LIGHT.dark;
    expect(ratio(D, ON_DARK)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(D, ON_DARK_2)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(D, ON_DARK_ACCENT)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(D, LIGHT.ruleStrong)).toBeGreaterThanOrEqual(3);
    expect(ratio(D, LIGHT.accent)).toBeGreaterThanOrEqual(3); // the result figure is 48px text (large)
    const scope = css.match(/\.es-site-problem,\s*\.es-site-bandwrap,\s*\.es-site-day,\s*\.es-site-endwrap \{([^}]*)\}/)![1];
    const t = Object.fromEntries([...scope.matchAll(/--s-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
    expect(t).toMatchObject({ paper: D, surface: D, ink: ON_DARK, "ink-2": ON_DARK_2, "ink-3": ON_DARK_2, rule: LIGHT.ruleStrong, deep: ON_DARK_ACCENT });
    expect(scope).toMatch(/background: #1d1b16;/);
    // the slip inside a dark band is light again
    const slip = css.match(/\.es-site-slip \{\s*--s-paper:([^}]*)\}/)![1];
    expect(slip).toContain("--s-surface: #f7f4ec;");
    expect(slip).toContain("--s-ink: #16150f;");
    expect(css).toMatch(/\.es-site-sum-result \.es-site-sum-fig \{\s*color: var\(--s-accent\);/);
    expect(css).toMatch(/\.es-site-band \{[^}]*padding: 88px var\(--s-pad\);/);
  });


  test("Archivo at weight 700 only, and no other display weights", () => {
    const weights = [...css.matchAll(/font-weight:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(weights.every((w) => [500, 600, 700].includes(w))).toBe(true);
    expect(css).toMatch(/\.es-site-d \{[^}]*font-weight: 700;/);
    expect(css).not.toMatch(/font-weight:\s*800/);
  });

  test("sliders are 44px tall and focus is visible", () => {
    expect(css).toMatch(/\.es-site-try input\[type="range"\] \{[^}]*height: 44px;/);
    expect(css).toContain(":focus-visible");
  });

  test("responsive rules: nav links hidden at 600px, hero phone min(300px, 78vw), vertical timeline", () => {
    expect(css).toMatch(/@media \(max-width: 600px\) \{\s*\.es-site-nl \{\s*display: none;/);
    expect(css).toContain("width: min(300px, 78vw);");
    expect(css).toMatch(/\.es-site-tl \{[^}]*border-left: 2px solid var\(--s-ink\);/);
    expect(css).toMatch(/@media \(max-width: 900px\) \{\s*\.es-site-sum li \{\s*flex: 1 1 100%;/);
  });

  test("the live result is announced politely", () => {
    const hero = sources["app/site/HeroLive.tsx"];
    expect(hero).toContain('aria-live="polite"');
    expect(hero).toContain("Comes in each month");
    expect(hero).toContain("EMI and SIP each month");
  });

  test("the problem receipt carries the canonical rows", () => {
    const extras = sources["app/site/Extras.tsx"];
    const html = renderToStaticMarkup(createElement(Problem));
    for (const row of ["EXAMPLE · THE 12TH OF DECEMBER", "Comes in each month", ">55,000<", "Home loan EMI · 20th", ">- 12,000<", "Index fund SIP · 25th", ">- 5,000<", "Left for everyday spending", ">38,000<", "December&#x27;s share from today", ">24,516<", "Days to go", ">20<", "₹1,225 today"]) {
      expect(html).toContain(row);
    }
    expect(extras).toContain("formatINR(EXAMPLE_NET)");
  });
});

describe("landing page: the one example, 12 December", () => {
  test("20 days left, today counted (day 12 of 31): 55,000 coming in is 1,774 a day before EMI and SIP and 1,225 after (the app's own sums)", () => {
    expect(EXAMPLE_DAYS_LEFT).toBe(20);
    expect(EXAMPLE_FIXED).toBe(17000);
    expect(EXAMPLE_NET).toBe(38000);
    expect(EXAMPLE_USED_BEFORE).toBe(19516.13);
    expect(EXAMPLE_REST).toBe(35483.87);
    expect(EXAMPLE_REST_AFTER).toBe(24516.13);
    expect(EXAMPLE_BEFORE).toBe(1774);
    expect(EXAMPLE_AFTER).toBe(1225);
    expect(EXAMPLE).toMatchObject({ income: 55000, emi: 12000, emiDay: 20, sip: 5000, sipDay: 25 });
  });

  test("the page's maths is the app's: startShare gives the same numbers for the example, across months and fixed costs", () => {
    const rule = (id: string, amount: number, day: number) => ({ id, remark: id, amount, day, category: "x", frequency: "monthly" as const, active: true, createdAt: 1 });
    const rules = [rule("EMI", EXAMPLE.emi, EXAMPLE.emiDay), rule("SIP", EXAMPLE.sip, EXAMPLE.sipDay)];
    const on = new Date(2026, 11, EXAMPLE.today, 10);
    const app = startShare({ income: EXAMPLE.income, rules, now: on });
    expect(app.perDay).toBe(EXAMPLE_AFTER);
    expect(app.usedBefore).toBe(startFigures(EXAMPLE.income, EXAMPLE_FIXED).usedBefore);
    expect(app.free).toBe(EXAMPLE_REST_AFTER);
    expect(startShare({ income: EXAMPLE.income, rules: [], now: on }).perDay).toBe(EXAMPLE_BEFORE);
    // every slider position the card can show agrees with the app
    for (const income of [20000, 33000, 55000, 87500, 200000]) {
      for (const fixed of [0, 3500, 17000, 60000]) {
        const r = fixed > 0 ? [rule("F", fixed, 20)] : [];
        expect([income, fixed, dailyFigure(income, fixed)]).toEqual([income, fixed, Math.max(0, startShare({ income, rules: r, now: on }).perDay)]);
      }
    }
  });

  test("the sliders start on the example and share it over the days after today", () => {
    expect(TRY.income.start).toBe(55000);
    expect(TRY.fixed.start).toBe(17000);
    expect(TRY.days).toBe(20);
    expect(dailyFigure(TRY.income.start, TRY.fixed.start)).toBe(1225);
  });

  test("the older 19-day and 20-day figures are nowhere on the page", () => {
    expect(shown).not.toMatch(/1,867|1,290|÷ 19|19 days|2,750|1,900|\b2750\b|\b1900\b|(?<!\d)2,894|(?<!\d)2,000/);
    const html = [Problem, Story, Trick, HeroStrip, MonthReceiptDemo].map((C) => renderToStaticMarkup(createElement(C))).join("");
    expect(html).not.toMatch(/1,867|1,290|19 days|÷ 19|(?<!\d)2,894|₹2,000/);
  });

  test("the band sums 55,000 - 17,000, 24,516 of December from today, over 20 days = 1,225, from the lib", () => {
    const html = renderToStaticMarkup(createElement(Trick));
    for (const n of ['data-count="55000"', 'data-count="17000"', 'data-count="24516"', 'data-count="20"', 'data-count="1225"']) expect(html).toContain(n);
    expect(html).toContain("comes in each month");
    expect(html).toContain("20 of 31 days");
    expect(html).not.toContain("left this month");
  });
});

describe("landing page: the hero and the examples", () => {
  test("one primary button in the hero: Open the app. No second button or competing link", () => {
    const after = page.slice(page.indexOf("after={"), page.indexOf("<HeroStrip"));
    expect([...after.matchAll(/<OpenApp\b/g)]).toHaveLength(1);
    expect(after).not.toMatch(/es-site-link|es-site-btn/);
    expect(css).not.toContain(".es-site-link");
    // the quiet one is an inline text link inside the fine print
    expect(after).toMatch(/<p className="es-site-fine">[\s\S]*<a className="es-site-plain" href="#how">\s*See how it works/);
    expect(css).toMatch(/\.es-site-plain \{[^}]*text-decoration: underline;/);
    expect(after).not.toContain("Put it on your phone</a>");
  });

  test("the sample ledgers say Example", () => {
    expect(renderToStaticMarkup(createElement(Problem))).toContain("EXAMPLE · THE 12TH OF DECEMBER");
    expect(renderToStaticMarkup(createElement(MonthReceiptDemo))).toContain("DECEMBER · EXAMPLE");
    expect(renderToStaticMarkup(createElement(HeroStrip))).toContain("EXAMPLE · 12 DECEMBER");
  });

  test("the hero receipt strip: four rows from the canonical numbers, static", () => {
    const html = renderToStaticMarkup(createElement(HeroStrip));
    expect([...html.matchAll(/es-site-hstrip-row/g)]).toHaveLength(4);
    for (const t of ["Comes in each month", "₹ 55,000", "- ₹ 17,000", "₹ 24,516", "₹ 1,225", "over 20 days"]) expect(html).toContain(t);
    expect(html).not.toMatch(/data-reveal|data-count|es-site-ln/);
    expect(page.indexOf("<HeroLive")).toBeLessThan(page.indexOf("<HeroStrip />"));
    expect(page.indexOf("<HeroStrip />")).toBeLessThan(page.indexOf("<Problem />"));
  });

  test("the offline drawing: inline, decorative, palette tokens only, with the text carrying the meaning", () => {
    const svg = renderToStaticMarkup(createElement(OfflineArt));
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toMatch(/#[0-9a-f]{3,6}\b|<image|<text/i);
    for (const c of svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)) expect(c[1] === "none" || c[1].startsWith("var(--s-")).toBe(true);
    expect(page).toContain("works with no signal");
    expect(page.indexOf("<OfflineArt />")).toBeGreaterThan(page.indexOf('id="install"'));
  });

  test("the rhythm: light and dark bands alternate, never two dark in a row, 4 dark and 8 light", () => {
    const order = [...page.matchAll(/<(HeroLive|HeroStrip|Problem|WhatYouGet|Trick|Story|MonthReceiptDemo|DayWithIt|ShouldI|Keeps)\b|id="(install|faq|open)"/g)].map((m) => m[1] ?? m[2]);
    expect(order).toEqual(["HeroLive", "HeroStrip", "Problem", "WhatYouGet", "Trick", "Story", "MonthReceiptDemo", "DayWithIt", "ShouldI", "Keeps", "install", "faq", "open"]);
    const dark = new Set(["Problem", "Trick", "DayWithIt", "open"]);
    const bands = order.filter((n) => n !== "HeroStrip"); // the strip is part of the hero's ground
    for (let i = 1; i < bands.length; i++) expect(dark.has(bands[i]) && dark.has(bands[i - 1])).toBe(false);
    expect(bands.filter((n) => dark.has(n))).toHaveLength(4);
    expect(bands.filter((n) => !dark.has(n))).toHaveLength(8);
    const bg = (sel: string) => css.match(new RegExp(`${sel.replace(/\./g, "\\.")} \\{[^}]*?background: var\\(--s-(paper|surface)\\);`))?.[1];
    expect(bg(".es-site-get")).toBe("surface");
    expect(bg(".es-site-how")).toBe("paper");
    expect(bg(".es-site-ridge")).toBe("surface");
    expect(bg(".es-site-wish")).toBe("paper");
    expect(bg(".es-site-keeps")).toBe("surface");
    expect(bg(".es-site-install")).toBe("paper");
    expect(bg(".es-site-faq")).toBe("surface");
    expect(bg(".es-site-foot")).toBe("paper");
    // the dark bands are full width, not cards
    expect(css).not.toMatch(/\.es-site-(band|end) \{[^}]*border-radius/);
  });
});

describe("landing page: the Try it card", () => {
  test("the daily figure is the even share of the rest of the month over 20 days, floored, never below 0", () => {
    expect(dailyFigure(55000, 17000)).toBe(1225);
    expect(dailyFigure(55000, 0)).toBe(1774); // 1774.19 floored, like the app, not rounded
    expect(dailyFigure(20000, 100000)).toBe(0);
    expect(dailyFigure(55500, 0)).toBe(1790);
    expect(dailyFigure(NaN, 0)).toBe(0);
  });

  test("Indian digit grouping, the same on server and browser", () => {
    expect(formatINR(0)).toBe("0");
    expect(formatINR(900)).toBe("900");
    expect(formatINR(1900)).toBe("1,900");
    expect(formatINR(55000)).toBe("55,000");
    expect(formatINR(100000)).toBe("1,00,000");
    expect(formatINR(12345678)).toBe("1,23,45,678");
  });

  test("the sliders have labels and the ranges asked for", () => {
    const hero = sources["app/site/HeroLive.tsx"];
    expect(hero).toContain('<label htmlFor="try-left">Comes in each month</label>');
    expect(hero).toContain('<label htmlFor="try-fixed">EMI and SIP each month</label>');
    const lib = readSource("lib/landing.ts");
    expect(lib).toContain("income: { min: 20000, max: 200000, step: 1000, start: EXAMPLE.income }");
    expect(lib).toContain("fixed: { min: 0, max: 100000, step: 500, start: EXAMPLE_FIXED }");
    expect(TRY.income).toMatchObject({ min: 20000, max: 200000, step: 1000, start: 55000 });
    expect(TRY.fixed).toMatchObject({ min: 0, max: 100000, step: 500, start: 17000 });
  });
});

describe("landing page: the logo is the app's own mark", () => {
  const mark = readSource("app/site/Mark.tsx");
  const code = stripComments(mark);

  test("one mark, drawn from the month ring's geometry, with its accessible name", () => {
    expect(code).toContain('aria-label="ExpenStream mark"');
    expect(code).toContain('viewBox="0 0 100 100"');
    expect(code).toContain('d="M15.62 66.18 A38 38 0 0 1 50 12"');
    expect(code).toContain('strokeDasharray="0.01 19"');
    expect(code).toContain('d="M50 12 A38 38 0 1 1 15.62 66.18"');
    expect(code).toContain("strokeWidth={5.5}");
    expect(code).toContain("strokeWidth={10}");
    expect(code).toContain("<circle cx={15.62} cy={66.18} r={11}");
    expect(code).toContain("strokeWidth={6}");
    // the geometry matches the app's ring (r 38, stroke 10, dot 11)
    expect(readSource("components/paper/MonthRing.tsx")).toContain("{ cx: 50, cy: 50, r: 38, stroke: 10, dotR: 11 }");
  });

  test("it does not import the app's component (that module is a client-side one)", () => {
    expect(code).not.toMatch(/^import /m);
    expect(code).not.toContain("MonthRing");
  });

  test("header 32px with the Archivo wordmark, install icon 72px, footer 24px", () => {
    expect(page).toMatch(/es-site-brand es-site-d">\s*<Mark size=\{32\} \/>\s*ExpenStream/);
    expect(page).toContain("<AppIcon size={72} />");
    expect(page).toMatch(/es-site-foot-brand">\s*<Mark size=\{24\} \/>/);
  });

  test("the header and footer mark ring is ink with a paper outline on the dot", () => {
    expect(code).toContain('ink = "var(--s-ink)", ground = "var(--s-paper)"');
    expect(code).toContain("stroke={ground}");
  });

  test("no second, invented logo: no image, no other svg, no icon file in the page", () => {
    const pageCode = stripComments(all);
    expect(pageCode).not.toMatch(/<img\b|next\/image|<Image\b/);
    expect(pageCode).not.toMatch(/\/icons\//);
    // Mark.tsx draws the logo (twice: the mark and the real icon); the others draw only
    // illustration (the verdict folds, the story phone's ring), never a logo.
    const svgFiles = FILES.filter((f) => /<svg\b/.test(stripComments(sources[f])));
    expect([...svgFiles].sort()).toEqual(["app/site/Extras.tsx", "app/site/Mark.tsx", "app/site/Story.tsx"]);
    expect([...stripComments(mark).matchAll(/<svg\b/g)]).toHaveLength(2);
    expect([...stripComments(page).matchAll(/<Mark\b|<AppIcon\b/g)]).toHaveLength(3);
  });
});
