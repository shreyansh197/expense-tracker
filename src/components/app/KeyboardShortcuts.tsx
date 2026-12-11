"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * The shortcuts people already know, for an iPad or a laptop with a
 * keyboard: ⌘N new entry, ⌘F search, ⌘Z undo, ⌘, settings. (⌘1–8 picks a
 * category inside the log form; that one lives with the form.)
 *
 * Each acts on what is on screen — the dock's Log button, the search
 * field, the toast's Undo — so a shortcut can never do something the
 * screen itself does not offer.
 */
export function KeyboardShortcuts() {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      // A dialog or the log form owns the keyboard while it is open.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const key = e.key.toLowerCase();
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? "");

      if (key === "n") {
        e.preventDefault();
        const add = document.querySelector<HTMLElement>('button[aria-label="Log a spend"]');
        if (add) add.click();
        else router.push("/?action=add");
      } else if (key === "f") {
        e.preventDefault();
        const focus = () => {
          const box = document.querySelector<HTMLInputElement>("[data-es-search]");
          box?.focus();
          box?.select();
          return !!box;
        };
        if (focus()) return;
        // Search lives on the Month screen's "All entries" page.
        const tab = Array.from(document.querySelectorAll<HTMLElement>("button")).find(
          (b) => b.textContent?.trim() === "All entries",
        );
        if (tab) {
          tab.click();
          setTimeout(focus, 80);
        } else router.push("/analytics");
      } else if (key === ",") {
        e.preventDefault();
        router.push("/settings");
      } else if (key === "z" && !typing) {
        const undo = document.querySelector<HTMLElement>("[data-es-undo]");
        if (undo) {
          e.preventDefault();
          undo.click();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}
