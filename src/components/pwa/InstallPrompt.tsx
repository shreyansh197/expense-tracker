"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/you/parts";
import {
  INSTALL_BENEFIT,
  detectInstallPlatform,
  installOrder,
  installSteps,
  isInstalledApp,
  markInstallDismissed,
  readInstallDismissed,
  shouldShowInstallPrompt,
  type InstallPlatform,
} from "@/lib/installPrompt";
import "@/components/paper/paper.css";
import "@/components/paper/folds.css";

/** The browser's install event, kept on window by the root layout's inline script. */
interface DeferredInstall {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: string }>;
}
const stored = (): DeferredInstall | null => (typeof window === "undefined" ? null : ((window as unknown as { __pwaInstallPrompt?: DeferredInstall | null }).__pwaInstallPrompt ?? null));

/**
 * "Add to Home Screen": one short sheet, once per device, when Today first
 * appears after first run, and never inside the installed app. The steps for
 * the device lead; the other device's sit under "Other devices". Android's
 * own install button is used when the browser has offered it.
 *
 * `ready` is true once first run is over and Today is showing.
 */
export function InstallPrompt({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("other");
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    if (!ready || typeof window === "undefined") return;
    let installed = false;
    try {
      installed = isInstalledApp(window.matchMedia("(display-mode: standalone)").matches, (navigator as Navigator & { standalone?: boolean }).standalone);
    } catch {
      /* no matchMedia: assume a browser tab */
    }
    if (!shouldShowInstallPrompt({ ready, installed, dismissed: readInstallDismissed() })) return;
    // A beat after Today lands, so the first sight is the number.
    const id = window.setTimeout(() => {
      setPlatform(detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints));
      setCanPrompt(!!stored());
      setOpen(true);
    }, 1200);
    return () => window.clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    if (!open) return;
    const on = () => window.setTimeout(() => setCanPrompt(!!stored()), 0);
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, [open]);

  const dismiss = () => {
    markInstallDismissed();
    setOpen(false);
  };

  const install = async () => {
    const p = stored();
    if (!p) return;
    try {
      await p.prompt();
      await p.userChoice;
    } catch {
      /* the browser declined to show it: the steps are still there */
    }
    (window as unknown as { __pwaInstallPrompt?: unknown }).__pwaInstallPrompt = null;
    dismiss();
  };

  const [lead, other] = installOrder(platform);
  const withButton = lead === "android" && canPrompt;
  const block = (which: "ios" | "android", prompt: boolean) => {
    const s = installSteps(which, prompt);
    return (
      <div className="es-install-steps">
        <p className="es-mono es-install-cap">{s.title.toUpperCase()}</p>
        <ol>
          {s.steps.map((t, i) => (
            <li key={t}>
              <span className="es-mono" aria-hidden="true">
                {i + 1}
              </span>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  };

  return (
    <Sheet open={open} onClose={dismiss} title="Add to your home screen" kicker="OPEN IT FASTER">
      <p className="es-install-lede">{INSTALL_BENEFIT}</p>
      {block(lead, withButton)}
      <details className="es-install-other">
        <summary className="es-btn">Other devices</summary>
        {block(other, other === "android" && canPrompt)}
      </details>
      <div className="es-install-act">
        {withButton && (
          <button type="button" className="es-btn es-press es-setup-cta" onClick={() => void install()}>
            Install
          </button>
        )}
        <button type="button" className={`es-btn es-press es-setup-cta${withButton ? " es-setup-quiet" : ""}`} onClick={dismiss}>
          Not now
        </button>
      </div>
    </Sheet>
  );
}
