/// <reference types="jest" />
/**
 * Apple's Human Interface Guidelines, the parts that can be checked from
 * source: touch targets, text sizes, contrast, motion people can skip.
 */
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { TINTS, whiteOn } from "@/components/home/palette";

const SRC = join(__dirname, "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const css = read("components/paper/paper.css");

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

function lum(hex: string): number {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** The first value of a token in the light block, and the first in the dark one. */
function token(name: string): { light: string; dark: string } {
  const all = [...css.matchAll(new RegExp(`--${name}: (#[0-9a-f]{6});`, "g"))].map((m) => m[1]);
  return { light: all[0], dark: all[1] };
}

describe("touch targets (HIG: 44×44pt)", () => {
  test("every button and tappable row carries an invisible pad up to 44pt", () => {
    expect(css).toMatch(/:where\(button, \.es-btn, a\.es-srow, \.es-hit, \.es-press, \.es-you-nav-row, \[role="switch"\], \[role="tab"\], \[role="radio"\]\)::after \{[^}]*top: min\(0px, calc\(\(100% - 44px\) \/ 2\)\);/);
  });
  test("the pad has no specificity, so it never moves a control that positions itself", () => {
    expect(css).toMatch(/:where\(button, [^)]*\) \{\s*position: relative;\s*\}/);
  });
});

describe("text size (HIG: nothing under 11pt)", () => {
  test("no component sets a font size below 11", () => {
    const small: string[] = [];
    for (const f of walk(join(SRC, "components"))) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/fontSize[:=]\s*\{?\s*(\d+(?:\.\d+)?)\b/g)) if (parseFloat(m[1]) < 11) small.push(`${f.slice(SRC.length + 1)}: ${m[1]}`);
    }
    expect(small).toEqual([]);
  });
  test("big figures you type keep their size on a phone, past the iOS 16px rule", () => {
    for (const n of [30, 38, 44]) expect(css).toContain(`.es-fs-${n} { font-size: ${n}px !important; }`);
    expect(css).toContain(".es-fs-hero { font-size: 54px !important; }");
    expect(read("components/you/BudgetScreen.tsx")).toContain('draft.length > 9 ? "es-fs-hero-s" : "es-fs-hero"');
    expect(read("components/welcome/SignInScreen.tsx")).toContain("es-fs-44");
  });
});

describe("contrast (HIG: 4.5:1 for text)", () => {
  test.each(["ink-4", "over", "ok"])("--%s reads on paper and on a card, day and night", (name) => {
    const t = token(name);
    const paper = token("paper");
    const card = token("card");
    expect(ratio(t.light, paper.light)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.light, card.light)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.dark, paper.dark)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.dark, card.dark)).toBeGreaterThanOrEqual(4.5);
  });
  test("white reads on every category colour, and on the faint chips drawn over it", () => {
    for (const [name, hex] of Object.entries(TINTS)) {
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
      const chip = rgb.map((v) => v * 0.9 + 255 * 0.1) as [number, number, number];
      expect([name, whiteOn(rgb) >= 4.5, whiteOn(chip) >= 4.5]).toEqual([name, true, true]);
    }
    expect(css).toContain("--on-cat-soft: rgba(255, 255, 255, 0.1);");
  });
  test("a stamp is printed in full-strength ink", () => {
    expect(css).toMatch(/\.es-stamp \{[^}]*opacity: 1;/);
  });
});

describe("motion and time (HIG: let people cancel; avoid short timers)", () => {
  test("a tap or a key ends the launch animation", () => {
    const splash = read("components/app/LaunchSplash.tsx");
    expect(splash).toContain('window.addEventListener("pointerdown", skip, { once: true });');
    expect(splash).toContain('window.addEventListener("keydown", skip, { once: true });');
  });
  test("Undo stays up long enough to reach", () => {
    expect(read("components/home/HomeScreen.tsx")).toMatch(/const TOAST_MS = 7000;/);
  });
});

describe("second pass: the rest of the guidelines", () => {
  test("Launching: the month draws in on every launch, slow enough to read, and a tap ends it", () => {
    const splash = read("components/app/LaunchSplash.tsx");
    expect(splash).not.toContain("SPLASH_SEEN_KEY");
    // Full on a cold launch; a reopen within minutes gets the short fade.
    expect(read("lib/launch.ts")).toContain("export const WARM_MS = 5 * 60 * 1000;");
    expect(splash).toContain("const warm = launchIsWarm();");
    expect(splash).toContain('const reduce = warm || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);');
    expect(splash).toContain("later(() => tryFly(12), reduce ? 250 : 1750);");
    expect(splash).toContain('window.addEventListener("pointerdown", skip, { once: true });');
  });
  test("Sheets: swipe down closes, and typed text is not thrown away silently", () => {
    const parts = read("components/you/parts.tsx");
    expect(parts).toContain('className="es-sheet-grab"');
    expect(parts).toContain("if (d.dy > SHEET_SWIPE_CLOSE) close.current();");
    expect(parts).toContain('title: "Discard what you typed?"');
    expect(parts).toContain('cancelLabel: "Keep Editing"');
    expect(read("components/home/MorphExpenseForm.tsx")).toContain('title: "Discard this entry?"');
  });
  test("every Sheet sits inside the confirm provider", () => {
    const p = read("app/providers.tsx");
    expect(p.indexOf("<ConfirmProvider>")).toBeLessThan(p.indexOf("<ConflictReviewSheet />"));
  });
  test("Gestures: touch and hold or right-click reaches a row's actions", () => {
    const row = read("components/paper/SwipeRow.tsx");
    expect(row).toContain("const HOLD_MS = 500;");
    expect(row).toContain("onContextMenu=");
  });
  test("Keyboards: the standard shortcuts exist", () => {
    const k = read("components/app/KeyboardShortcuts.tsx");
    for (const key of ['"n"', '"f"', '","', '"z"']) expect(k).toContain(`key === ${key}`);
    expect(read("app/providers.tsx")).toContain("<KeyboardShortcuts />");
    expect(read("components/home/HomeToast.tsx")).toContain('data-es-undo=""');
    expect(read("components/month/MonthReceipt.tsx")).toContain('data-es-search=""');
  });
  test("the Log a spend shortcut opens the form", () => {
    expect(read("components/home/HomeScreen.tsx")).toContain('.get("action") !== "add"');
  });
  test("Typography: text follows the system text size, up to a cap", () => {
    const t = read("components/app/SystemTextSize.tsx");
    expect(t).toContain("font:-apple-system-body");
    expect(t).toContain("const MAX_SCALE = 1.2;");
    expect(read("app/providers.tsx")).toContain("<SystemTextSize />");
  });
  test("Search: a clear button and a Search key", () => {
    const m = read("components/month/MonthReceipt.tsx");
    expect(m).toContain('aria-label="Clear search"');
    expect(m).toContain('enterKeyHint="search"');
  });
  test("Color: an over day is not marked by colour alone", () => {
    const c = read("components/home/BubbleCalendar.tsx");
    expect(c).toContain("0 0 0 3.5px var(--over)");
    expect(c).toContain(", over the day's share");
  });
  test("Pointing devices: buttons and rows answer a hover", () => {
    expect(css).toContain("@media (hover: hover) and (pointer: fine)");
  });
  test("Sharing: a copy goes through the share sheet where there is one", () => {
    expect(read("components/you/DataScreen.tsx")).toContain("navigator.share({ files: [file]");
  });
  test("Notifications inform; they do not hand out tasks or pressure", () => {
    const all = read("lib/notificationDigest.ts");
    expect(all).not.toMatch(/Add today's spending|Streak at risk|quick log before/);
  });
});

describe("third pass: what was left over", () => {
  test("Notifications: each kind has its own switch, and amounts can be hidden", () => {
    const screen = read("components/you/NotificationsScreen.tsx");
    for (const k of ["eveningReminder", "weeklyDigest", "budgetAlerts", "smartNudges", "billReminders"]) expect(screen).toContain(`key: "${k}"`);
    expect(screen).toContain('label="Hide amounts"');
    expect(read("app/settings/notifications/page.tsx")).toContain("<NotificationsScreen />");
    expect(read("components/you/YouScreen.tsx")).toContain('"/settings/notifications"');
    const route = read("app/api/push/send/route.ts");
    expect(route).toContain("prefs.billReminders !== false");
    expect(route).toContain("withoutAmounts(composed)");
  });
  test("a notification with amounts hidden carries no figures", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { withoutAmounts } = require("@/lib/notificationDigest");
    const base = { tag: "t", url: "/" };
    for (const type of ["evening-reminder", "weekly-digest", "smart-nudge", "bill-reminder", "budget-alert", "wish-fits", "something-new"]) {
      const out = withoutAmounts({ ...base, type, title: "Today: ₹1,240", body: "Rent, ₹18,000. 3 entries, ₹240 over." });
      expect(out.title + out.body).not.toMatch(/\d/);
      expect(out.tag).toBe("t");
    }
    const quiet = { ...base, type: "evening-reminder", title: "Nothing on paper today", body: "Spent something? Log it now — tomorrow's figure is worked out from today's." };
    expect(withoutAmounts(quiet)).toEqual(quiet);
  });
  test("Search reaches every month", () => {
    expect(read("components/month/MonthReceipt.tsx")).toContain("<OtherMonths");
    expect(read("components/month/OtherMonths.tsx")).toContain("IN OTHER MONTHS");
  });
  test("the reminder card has one button and a quiet dismiss", () => {
    const card = read("components/home/HomeSlipCard.tsx");
    expect(card).not.toContain("Not now");
    expect(card).toContain('aria-label="Dismiss"');
  });
  test("month stamps are 11px or more", () => {
    expect(css).not.toMatch(/font-size: 8(\.5)?px/);
  });
});

describe("the 44pt pad never takes a neighbour's taps", () => {
  test("a row that only holds controls has no pad of its own", () => {
    // div.es-srow wraps a switch or a button; a pad over it would sit on top of them.
    expect(css).not.toMatch(/:where\(button, \.es-btn, \.es-srow,/);
  });
  test("edge-to-edge segments opt out", () => {
    expect(css).toMatch(/\.es-nopad::after \{\s*content: none;/);
    expect(read("components/month/MonthDesk.tsx")).toContain('className="es-btn es-press es-nopad"');
  });
});
