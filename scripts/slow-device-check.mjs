#!/usr/bin/env node
/**
 * How the app feels on a slow phone on a slow network.
 *
 * Opens each main screen in Chromium with the CPU slowed 4x and the network
 * throttled to Lighthouse's "slow 4G" (150 ms round trip, 1.6 Mbps down,
 * 750 kbps up), the way a budget Android phone on a weak signal sees it,
 * and reports for each screen:
 *
 *   FCP   first paint of content
 *   LCP   when the biggest thing on screen has painted
 *   load  when the page's load event fired
 *   JS    JavaScript transferred for that page
 *
 * Budgets (LCP 2.5 s, FCP 1.8 s — Google's "good" thresholds for mobile)
 * are checked; any screen over budget makes the run exit with code 1, so it
 * can gate a release.
 *
 * Usage
 *   npm run build && npm run start          # in one terminal
 *   npm run perf:slow                       # in another
 *
 *   npm run perf:slow -- --url https://your-app.vercel.app
 *   npm run perf:slow -- --save-login       # sign in once in a real window;
 *                                           # later runs test signed-in screens
 *   npm run perf:slow -- --chrome "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
 *
 * Needs Playwright's Chromium once: npx playwright install chromium
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const BASE = arg("url", "http://localhost:3000").replace(/\/$/, "");
const STATE = arg("state", ".perf-login.json");
const ROUTES = (arg("routes", "/,/analytics,/business,/settings")).split(",");
const BUDGET = { lcp: Number(arg("lcp", 2500)), fcp: Number(arg("fcp", 1800)) };
/** Use an installed Chrome instead of Playwright's Chromium: --chrome <path>. */
const LAUNCH = arg("chrome") ? { executablePath: arg("chrome") } : {};

/** Lighthouse's mobile throttling. */
const NETWORK = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
const CPU_SLOWDOWN = 4;
/** A mid-size phone. */
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

if (args.includes("--save-login")) {
  const browser = await chromium.launch({ ...LAUNCH, headless: false });
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await page.goto(BASE);
  console.log(`Sign in in the window that opened. When Today shows, come back here and press Enter.`);
  await new Promise((r) => process.stdin.once("data", r));
  await context.storageState({ path: STATE });
  await browser.close();
  console.log(`Saved the sign-in to ${STATE}. It is a login: keep it out of git.`);
  process.exit(0);
}

const browser = await chromium.launch(LAUNCH);
const signedIn = existsSync(STATE);
const rows = [];
let failed = false;

for (const route of ROUTES) {
  const context = await browser.newContext({ ...PHONE, ...(signedIn ? { storageState: STATE } : {}) });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", NETWORK);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });

  let js = 0;
  page.on("response", async (res) => {
    if (!res.url().endsWith(".js") && !res.headers()["content-type"]?.includes("javascript")) return;
    const len = Number(res.headers()["content-length"]);
    if (len) js += len;
    else {
      try {
        js += (await res.body()).length;
      } catch {
        /* streamed or gone */
      }
    }
  });

  // Watch for LCP before anything paints.
  await page.addInitScript(() => {
    window.__lcp = 0;
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      /* not supported */
    }
  });

  const started = Date.now();
  await page.goto(BASE + route, { waitUntil: "load", timeout: 120_000 });
  const load = Date.now() - started;
  // LCP settles once the page stops painting; give it a moment, then read.
  await page.waitForTimeout(3000);
  const { fcp, lcp } = await page.evaluate(() => ({
    fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0,
    lcp: window.__lcp ?? 0,
  }));

  const over = [lcp > BUDGET.lcp && "LCP", fcp > BUDGET.fcp && "FCP"].filter(Boolean);
  if (over.length) failed = true;
  rows.push({
    screen: route,
    FCP: `${(fcp / 1000).toFixed(2)} s`,
    LCP: `${(lcp / 1000).toFixed(2)} s`,
    load: `${(load / 1000).toFixed(2)} s`,
    JS: `${Math.round(js / 1024)} KB`,
    "": over.length ? `over budget: ${over.join(", ")}` : "ok",
  });
  await context.close();
}

await browser.close();
console.log(`\n${BASE} — 4x slower CPU, slow 4G${signedIn ? ", signed in" : ", signed out (run --save-login to test signed-in screens)"}`);
console.table(rows);
console.log(`Budgets: FCP ${BUDGET.fcp / 1000} s, LCP ${BUDGET.lcp / 1000} s.`);
process.exit(failed ? 1 : 0);
