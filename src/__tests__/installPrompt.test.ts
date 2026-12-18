/// <reference types="jest" />
import {
  INSTALL_PROMPT_KEY,
  detectInstallPlatform,
  installOrder,
  installSteps,
  isInstalledApp,
  markInstallDismissed,
  readInstallDismissed,
  shouldShowInstallPrompt,
} from "@/lib/installPrompt";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

describe("detectInstallPlatform", () => {
  test("iPhone, iPad and an iPad that says Macintosh are ios", () => {
    expect(detectInstallPlatform(IPHONE)).toBe("ios");
    expect(detectInstallPlatform("Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X)")).toBe("ios");
    expect(detectInstallPlatform(IPAD_DESKTOP, 5)).toBe("ios");
  });
  test("a real Mac (no touch) is not ios", () => {
    expect(detectInstallPlatform(IPAD_DESKTOP, 0)).toBe("other");
  });
  test("Android and desktop", () => {
    expect(detectInstallPlatform(ANDROID, 5)).toBe("android");
    expect(detectInstallPlatform(DESKTOP)).toBe("other");
  });
});

describe("shouldShowInstallPrompt", () => {
  test("shows once first run is over, in a browser tab, not yet asked", () => {
    expect(shouldShowInstallPrompt({ ready: true, installed: false, dismissed: false })).toBe(true);
  });
  test("not while first run is still open", () => {
    expect(shouldShowInstallPrompt({ ready: false, installed: false, dismissed: false })).toBe(false);
  });
  test("never inside the installed app", () => {
    expect(shouldShowInstallPrompt({ ready: true, installed: true, dismissed: false })).toBe(false);
  });
  test("never again once it was answered on this device", () => {
    expect(shouldShowInstallPrompt({ ready: true, installed: false, dismissed: true })).toBe(false);
  });
});

describe("isInstalledApp", () => {
  test("display-mode standalone or iOS navigator.standalone", () => {
    expect(isInstalledApp(true, undefined)).toBe(true);
    expect(isInstalledApp(false, true)).toBe(true);
    expect(isInstalledApp(false, false)).toBe(false);
    expect(isInstalledApp(false, undefined)).toBe(false);
  });
});

describe("steps and order", () => {
  test("the device's own steps lead; the other sits under Other devices", () => {
    expect(installOrder("ios")).toEqual(["ios", "android"]);
    expect(installOrder("android")).toEqual(["android", "ios"]);
    expect(installOrder("other")).toEqual(["android", "ios"]);
  });
  test("iPhone and iPad: Share, then Add to Home Screen", () => {
    const s = installSteps("ios", false).steps.join(" ");
    expect(s).toContain("Share");
    expect(s).toContain("Add to Home Screen");
  });
  test("Android uses the install button when the browser offered one, else the menu", () => {
    expect(installSteps("android", true).steps[0]).toContain("Install");
    expect(installSteps("android", false).steps.join(" ")).toContain("browser menu");
    expect(installSteps("android", false).steps.join(" ")).toContain("Install app");
  });
});

describe("remembering the answer per device", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    });
  });
  test("not dismissed, then dismissed", () => {
    expect(readInstallDismissed()).toBe(false);
    markInstallDismissed();
    expect(store.has(INSTALL_PROMPT_KEY)).toBe(true);
    expect(readInstallDismissed()).toBe(true);
  });
  test("with no storage it never nags, and never throws", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error("denied");
        },
        setItem: () => {
          throw new Error("denied");
        },
      },
    });
    expect(readInstallDismissed()).toBe(true);
    expect(() => markInstallDismissed()).not.toThrow();
  });
});
