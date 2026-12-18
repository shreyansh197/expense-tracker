/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

const src = readSource("components/pwa/InstallPrompt.tsx");
const shell = readSource("components/layout/AppShell.tsx");

describe("InstallPrompt", () => {
  test("baseline contract", () => expectBaselineContract(src));
  test("reuses the app's Sheet and the layout's stored install event", () => {
    expect(src).toContain('import { Sheet } from "@/components/you/parts";');
    expect(src).toContain("__pwaInstallPrompt");
  });
  test("decision is the pure function, and dismissing is remembered", () => {
    expect(src).toContain("shouldShowInstallPrompt(");
    expect(src).toContain("markInstallDismissed()");
    expect(src).toContain("readInstallDismissed()");
  });
  test("looks at both standalone signals", () => {
    expect(src).toContain("(display-mode: standalone)");
    expect(src).toContain("standalone");
  });
  test("has the benefit line, an Install button for the browser's prompt, Not now, and Other devices", () => {
    expect(src).toContain("INSTALL_BENEFIT");
    expect(src).toContain("Install");
    expect(src).toContain("Not now");
    expect(src).toContain("Other devices");
    expect(src).toContain("<details");
  });
  test("mounted once, in the shell, and only after first run is done", () => {
    expect(shell.match(/<InstallPrompt /g)?.length).toBe(1);
    expect(shell).toContain("setInstallReady(true)");
    expect(shell.match(/setInstallReady\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(shell).toMatch(/<InstallPrompt ready=\{installReady && !needsSetup/);
  });
  test("there is no second install prompt anywhere in the app", () => {
    expect(readSource("components/pwa/AppReviewPrompt.tsx")).not.toContain("beforeinstallprompt");
  });
});
