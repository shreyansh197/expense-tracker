/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Everything the app says between screens — offline, a stuck change, a
 * toast, a page from an email — is paper now, not the old theme.
 */
const OLD_THEME = /var\(--(surface|text-primary|text-secondary|accent|danger-soft|warning-soft|primary)\b|className="[^"]*\b(px-\d|py-\d|rounded-(xl|2xl|full)|text-sm|bg-)/;

describe("no old theme left on the screens people can still reach", () => {
  test.each([
    "components/app/OfflineScreen.tsx",
    "components/sync/SyncDeadLetterBanner.tsx",
    "components/sync/ConflictReviewSheet.tsx",
    "components/ui/Toast.tsx",
    "components/ui/ConfirmDialog.tsx",
    "components/pwa/RecoveryCodeBanner.tsx",
    "components/pwa/AppReviewPrompt.tsx",
    "app/auth/reset-password/page.tsx",
    "app/auth/complete/page.tsx",
    "app/invite/[token]/page.tsx",
    "app/device-link/[token]/page.tsx",
    "app/privacy/page.tsx",
    "app/terms/page.tsx",
    "app/analytics/loading.tsx",
    "app/settings/loading.tsx",
  ])("%s", (rel) => {
    const src = readSource(rel);
    expect(src).not.toMatch(OLD_THEME);
    expect(src).not.toContain("lucide-react");
    expectBaselineContract(src);
  });
});

describe("offline", () => {
  const src = readSource("components/app/OfflineScreen.tsx");
  test("says what is safe, counting what is waiting to send", () => {
    expect(src).toContain("db.mutations");
    expect(src).toContain("will send when you're back");
  });
  test("closes the loop: Back online, then leaves on its own", () => {
    expect(src).toContain('"Back online"');
    expect(src).toContain("BACK_MS");
  });
  test("folds to a tab instead of being dismissed for good", () => {
    expect(src).toContain('className="es-bar-tab"');
    expect(src).toContain('setPhase("folded")');
  });
  test("ignores blips under 600ms", () => {
    expect(src).toContain("600");
  });
});

describe("changes that would not send", () => {
  const src = readSource("components/sync/SyncDeadLetterBanner.tsx");
  test("stays out of the way while offline", () => {
    expect(src).toContain("if (!online) return null;");
  });
  test("describes each change in words, and why it stuck", () => {
    expect(src).toContain("function describe(");
    expect(src).toContain("function reason(");
    expect(src).toContain('"The server turned it down"');
  });
  test("can try every one again at once", () => {
    expect(src).toContain("retryAll");
  });
});

describe("art", () => {
  const art = readSource("components/paper/Art.tsx");
  const css = readSource("components/paper/paper.css");
  test("is decoration, hidden from screen readers", () => {
    expect(art).toContain('"aria-hidden": true');
  });
  test("every drawing's motion stops under reduced motion", () => {
    const notices = css.slice(css.indexOf("── notices: art, banners, toasts, pages"));
    const rm = notices.slice(notices.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(rm).toContain(".es-art *");
    expect(rm).toContain(".es-bar");
    expect(rm).toContain(".es-toast");
  });
});

describe("the share prompt", () => {
  const src = readSource("components/pwa/AppReviewPrompt.tsx");
  test("shares the app, not a placeholder repository, and has no emoji", () => {
    expect(src).not.toContain("github.com/your-repo");
    expect(src).toContain("navigator.share");
    expect(src).not.toMatch(/[\u{1F300}-\u{1FAFF}⭐]/u);
  });
});

describe("pages reached from an email", () => {
  test.each(["app/auth/reset-password/page.tsx", "app/auth/complete/page.tsx", "app/invite/[token]/page.tsx", "app/device-link/[token]/page.tsx"])(
    "%s is a NoticePage",
    (rel) => {
      expect(readSource(rel)).toContain("<NoticePage");
    },
  );
  test("Terms and Privacy read on paper", () => {
    for (const rel of ["app/privacy/page.tsx", "app/terms/page.tsx"]) {
      const src = readSource(rel);
      expect(src).toContain('className="es-legal"');
      expect(src).toContain('className="es-home"');
    }
  });
});
