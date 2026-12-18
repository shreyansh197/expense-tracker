/**
 * Pure logic for the "Add to Home Screen" sheet shown once, when Today first
 * appears after first run: whether it is due, which device's steps lead, and
 * the per-device "already asked" memory. The component is InstallPrompt.
 */

export const INSTALL_PROMPT_KEY = "expenstream-install-prompt";

export type InstallPlatform = "ios" | "android" | "other";

/**
 * iPhone and iPad are "ios" (an iPad in desktop mode says Macintosh, but
 * has touch points a Mac has not); Android is "android"; anything else
 * (a desktop browser) is "other" and leads with the browser-menu steps.
 */
export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "other";
}

/** Already opened from the home screen: display-mode standalone, or iOS's own flag. */
export function isInstalledApp(displayModeStandalone: boolean, navigatorStandalone: boolean | undefined): boolean {
  return displayModeStandalone || navigatorStandalone === true;
}

/**
 * Show it only when: first run is finished and Today is up (`ready`), the
 * app is not already installed, and it has not been asked (or dismissed)
 * on this device before.
 */
export function shouldShowInstallPrompt(a: { ready: boolean; installed: boolean; dismissed: boolean }): boolean {
  return a.ready && !a.installed && !a.dismissed;
}

/** No storage to remember in: treated as asked, so it never nags. */
export function readInstallDismissed(): boolean {
  try {
    return localStorage.getItem(INSTALL_PROMPT_KEY) !== null;
  } catch {
    return true;
  }
}

export function markInstallDismissed(): void {
  try {
    localStorage.setItem(INSTALL_PROMPT_KEY, String(Date.now()));
  } catch {
    /* nothing to remember it in */
  }
}

export interface InstallSteps {
  title: string;
  steps: string[];
}

/** The steps for each device. `canPrompt`: the browser handed over its own install button. */
export function installSteps(platform: "ios" | "android", canPrompt: boolean): InstallSteps {
  if (platform === "ios") {
    return {
      title: "iPhone and iPad",
      steps: ["In Safari, tap the Share button.", "Scroll down and tap Add to Home Screen.", "Tap Add."],
    };
  }
  return {
    title: "Android",
    steps: canPrompt
      ? ["Tap Install below.", "Confirm when your phone asks."]
      : ["Open the browser menu (the three dots).", "Tap Install app, or Add to Home screen.", "Confirm when your phone asks."],
  };
}

/** Which device's steps lead, and which sit under "Other devices". */
export function installOrder(platform: InstallPlatform): ["ios" | "android", "ios" | "android"] {
  return platform === "ios" ? ["ios", "android"] : ["android", "ios"];
}

export const INSTALL_BENEFIT = "Open it from your home screen. It opens straight to today's number and works with no signal.";
