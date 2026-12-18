/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

/**
 * The You page's rows each open a page of their own, and none of them is
 * the old settings screen any more.
 */
describe("settings sub-pages", () => {
  const you = readSource("components/you/YouScreen.tsx");

  test("no row on the You page goes to the old screen", () => {
    expect(you).not.toContain("/settings/advanced");
    expect(you).not.toContain("Everything else");
    for (const href of ["/settings/recurring", "/settings/currency", "/settings/lock", "/settings/data#copy", "/settings/data#import", "/settings/data#delete", "/settings/account", "/settings/security"]) {
      expect(you).toContain(`"${href}"`);
    }
  });

  test("every row has a route", () => {
    for (const [slug, comp] of [["recurring", "RecurringScreen"], ["currency", "CurrencyScreen"], ["lock", "LockScreen"], ["data", "DataScreen"], ["account", "AccountScreen"], ["security", "SecurityScreen"]]) {
      const page = readSource(`app/settings/${slug}/page.tsx`);
      expect(page).toContain(`<${comp} />`);
      expect(page).toContain("<AppShell>");
    }
  });

  test("the pieces are shared, not copied", () => {
    expect(you).toContain('from "./parts"');
    expect(you).not.toContain("function Row(");
    expect(you).not.toContain("function Switch(");
  });

  test("the photo the user set is actually shown", () => {
    expect(you).toContain("<PhotoMount src={user?.avatarUrl}");
  });

  test("the evening nudge registers the device, not just the setting", () => {
    // Flipping the setting alone stored "on" and delivered nothing. You and
    // Home's one-time offer share one hook, so both do the whole job.
    const nudge = readSource("components/you/useEveningNudge.ts");
    expect(nudge).toContain("Notification.requestPermission()");
    expect(nudge).toContain("await subscribeToPush()");
    expect(nudge).toContain("await unsubscribeFromPush()");
    expect(nudge).toContain("resolvedOptions().timeZone");
    expect(you).toContain("useEveningNudge()");
    expect(readSource("components/home/HomeSlipCard.tsx")).toContain("useEveningNudge()");
  });
});

describe("your data", () => {
  const data = readSource("components/you/DataScreen.tsx");
  const wipe = readSource("lib/localWipe.ts");

  test("a copy is every entry, not the month on screen", () => {
    expect(data).toContain('db.expenses.where("workspaceId").equals(wid)');
    expect(data).not.toContain("currentMonth");
  });

  test("the importer is the tested one, loaded without its dialog", () => {
    expect(data).toContain('from "@/lib/csvImport"');
    expect(data).not.toContain("components/expenses/CSVImportWizard");
    expect(data).toContain("splitDuplicates(");
  });

  test("delete empties this phone, and only after the server has", () => {
    const server = data.indexOf("/api/workspaces/${wid}/data");
    const local = data.indexOf("await wipeLocalWorkspace(wid)");
    expect(server).toBeGreaterThan(-1);
    expect(local).toBeGreaterThan(server);
    for (const table of ["expenses", "ledgers", "payments", "mutations"]) {
      expect(wipe).toContain(`db.${table}.where("workspaceId").equals(workspaceId).delete()`);
    }
  });

  test("it does not promise other phones will empty", () => {
    expect(data).not.toMatch(/empty on their next sync/i);
    expect(data).toContain("Delete there as well");
  });

  test("only an owner is offered it", () => {
    expect(data).toContain('role === "OWNER"');
  });
});

describe("account and security", () => {
  const account = readSource("components/you/AccountScreen.tsx");
  const security = readSource("components/you/SecurityScreen.tsx");
  const lock = readSource("components/you/LockScreen.tsx");

  test("deleting the account leaves nothing on the device", () => {
    expect(account).toContain("await wipeEverythingLocal()");
    expect(readSource("lib/localWipe.ts")).toContain("await db.delete()");
  });

  test("deleting the account unmounts the app first, guards both error screens, wipes storage before the database", () => {
    const wipe = readSource("lib/localWipe.ts");
    expect(wipe.indexOf("localStorage.clear()")).toBeGreaterThan(-1);
    expect(wipe.indexOf("localStorage.clear()")).toBeLessThan(wipe.indexOf("await db.delete()"));
    expect(wipe.indexOf("sessionStorage.clear()")).toBeLessThan(wipe.indexOf("await db.delete()"));
    expect(account.indexOf("markLeavingForGood()")).toBeGreaterThan(-1);
    expect(account.indexOf("markLeavingForGood()")).toBeLessThan(account.indexOf("await wipeEverythingLocal()"));
    expect(readSource("components/layout/AppShell.tsx")).toContain("subscribeLeaving");
    expect(readSource("components/layout/AppShell.tsx")).toContain("Deleting your account…");
    const boundary = readSource("components/ui/ErrorBoundary.tsx");
    expect(boundary.match(/isLeavingForGood\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    const page = readSource("app/error.tsx");
    expect(page).toContain("isLocalWipeDone()");
    expect(page).toContain("subscribeWipeDone(reload)");
    expect(page).toContain('setTimeout(() => window.location.replace("/"), 8000)');
    expect(readSource("app/api/auth/delete-account/route.ts")).toContain("clearRefreshTokenCookie(res)");
  });

  test("the import preview shares the days Today counts", () => {
    expect(readSource("components/you/StatementImport.tsx")).toContain("ctx.forecast.spendDays, thisMonth");
  });

  test("a photo is shrunk before it is uploaded", () => {
    // It is returned on every 30-second heartbeat.
    expect(account).toContain("const PHOTO_EDGE = 256");
    expect(account).toContain('toDataURL("image/jpeg", 0.85)');
  });

  test("recovery codes are shown, and the reminder is cleared only once saved", () => {
    expect(security).toContain('localStorage.setItem(PENDING_CODES, "true")');
    expect(security).toContain("localStorage.removeItem(PENDING_CODES)");
  });

  test("changing or removing the PIN needs the current one", () => {
    expect(lock).toContain('"check-change"');
    expect(lock).toContain('"check-off"');
    expect(lock).toContain("await verifyPin(pin)");
  });
});

describe("categories", () => {
  const cats = readSource("components/you/CategoriesScreen.tsx");

  test("a new one can be added, named and coloured", () => {
    expect(cats).toContain('setEditing({ kind: "new" })');
    expect(cats).toContain("customCategories: [...custom, { id, label, color");
    expect(cats).toContain("CATEGORY_SWATCHES.map");
  });

  test("a name already taken is refused", () => {
    expect(cats).toContain("c.label.toLowerCase() === label.toLowerCase()");
    expect(cats).toContain("already exists.");
  });

  test("one with entries filed under it is deleted only after they are moved", () => {
    expect(cats).toContain("if (needsHome && !target) return;");
    expect(cats).toContain("Pick a category above for its entries.");
    expect(cats).toContain("await onMove(meta.id, target);");
    expect(cats).toContain('"Could not move its entries. Nothing was deleted."');
  });

  test("a deleted category or recurring payment is never brought back by repair", () => {
    expect(cats).toContain('withTombstone(settings.dismissedRecurringSuggestions, "category", meta.id)');
    // (the list it tombstones is the one planStartMonth may already have swapped the start marker in)
    expect(readSource("components/you/RecurringScreen.tsx")).toContain('withTombstone(plan.dismissedRecurringSuggestions ?? settings.dismissedRecurringSuggestions, "recurring", id)');
  });

  test("lost or doubled settings are put right by the app, not offered to the person", () => {
    const rec = readSource("components/you/RecurringScreen.tsx");
    expect(rec).not.toContain("Offer");
    expect(cats).not.toContain("Offer");
    expect(readSource("app/providers.tsx")).toContain("useSettingsRepair();");
  });

  test("swatch colours live outside components, where hex is allowed", () => {
    expect(cats).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    expect(readSource("lib/categorySwatches.ts")).toContain('name: "Leaf"');
  });
});

describe("every edit happens in a sheet, not a browser prompt", () => {
  test("no settings page uses window.prompt", () => {
    for (const f of ["BudgetScreen", "CategoriesScreen", "RecurringScreen", "AccountScreen", "SecurityScreen", "DataScreen", "LockScreen", "CurrencyScreen"]) {
      expect(readSource(`components/you/${f}.tsx`)).not.toContain("window.prompt");
    }
  });

  test("sub-pages arrive in motion, and keep still for anyone who asked them to", () => {
    const shell = readSource("components/you/SubScreen.tsx");
    const css = readSource("components/paper/paper.css");
    // Deeper slides in from the right, back from the left.
    expect(shell).toContain("className={enter}");
    expect(shell).toContain("onClick={markBack}");
    expect(readSource("components/paper/usePageEnter.ts")).toContain('"es-page-back"');
    expect(shell).toContain('className="es-stagger"');
    expect(css).toContain(".es-sheet-panel[data-leaving]");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.es-page-in,\s*\.es-page-back/);
  });
});

describe("the budget page keeps rollover reachable", () => {
  test("a switch for the setting the budget maths still reads", () => {
    const budget = readSource("components/you/BudgetScreen.tsx");
    expect(budget).toContain("rolloverEnabled: !rollover");
  });
});
