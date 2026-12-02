/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, "../..", rel), "utf-8");

describe("service worker never caches authenticated API responses", () => {
  const sw = read("public/sw.js");

  test("the fetch handler bypasses /api/ before any caching branch", () => {
    const bypass = sw.indexOf('url.pathname.startsWith("/api/")');
    const firstRespondWith = sw.indexOf("event.respondWith");
    expect(bypass).toBeGreaterThan(-1);
    expect(bypass).toBeLessThan(firstRespondWith);
  });

  test("activation purges API entries cached by earlier versions", () => {
    const activate = sw.slice(sw.indexOf('addEventListener("activate"'), sw.indexOf('addEventListener("fetch"'));
    expect(activate).toContain('startsWith("/api/")');
    expect(activate).toContain("cache.delete");
  });
});

describe("Google sign-in cannot take over an unverified account", () => {
  const callback = read("src/app/api/auth/google/callback/route.ts");

  test("requires Google to report the email as verified", () => {
    expect(callback).toContain("verified_email !== true");
  });

  test("refuses to link into a password account whose email was never verified", () => {
    expect(callback).toContain("emailVerifiedAt");
    expect(callback).toContain("throw new Error(UNVERIFIED_ACCOUNT)");
  });

  test("never forwards raw error text into the redirect URL", () => {
    expect(callback).not.toContain("message.slice(");
  });
});

describe("auth screen does not echo attacker-controlled URL text", () => {
  const modal = read("src/components/onboarding/AuthModal.tsx");

  test("the ?detail= and unknown ?error= values are never rendered", () => {
    expect(modal).not.toContain('searchParams.get("detail")');
    expect(modal).not.toMatch(/Sign-in error \(\$\{oauthError\}\)/);
  });
});

describe("exports never inject raw user text into HTML or spreadsheets", () => {
  const exporter = read("src/components/expenses/ExpenseExport.tsx");

  test("the PDF window escapes remark, category and currency symbol", () => {
    expect(exporter).toContain("escapeHtml(e.remark)");
    expect(exporter).toContain("escapeHtml(getCategoryLabel(e.category))");
    expect(exporter).not.toMatch(/\$\{e\.remark/);
  });

  test("CSV text columns go through the formula-safe field builder", () => {
    expect(exporter).toContain("csvTextField(e.remark");
    expect(exporter).toContain("csvTextField(getCategoryLabel(e.category))");
  });
});

describe("login does not reveal which emails are registered", () => {
  const login = read("src/app/api/auth/login/route.ts");

  test("an unknown account spends the same bcrypt time as a real check", () => {
    const unknownBranch = login.slice(login.indexOf("!user || user.deletedAt"), login.indexOf("verifyPassword(password"));
    expect(unknownBranch).toContain("spendPasswordCheckTime(password)");
  });

  test("error responses never expose internals", () => {
    for (const file of ["src/app/api/auth/login/route.ts", "src/app/api/auth/register/route.ts"]) {
      const src = read(file);
      expect(src).not.toContain("JWT_SECRET is missing");
      expect(src).not.toContain("errName");
      expect(src).not.toContain("schema is out of date");
    }
  });
});

describe("2FA brute-force protection", () => {
  test("verify-2fa limits attempts per account, not only per IP", () => {
    expect(read("src/app/api/auth/login/verify-2fa/route.ts")).toContain("`2fa-user:${userId}`");
  });

  test("disabling 2FA is rate-limited per user", () => {
    expect(read("src/app/api/auth/2fa/route.ts")).toContain("`2fa-disable:${auth.userId}`");
  });

  test("a recovery code is consumed with a conditional write", () => {
    expect(read("src/app/api/auth/login/verify-2fa/route.ts")).toContain("${codeHash} = ANY(recovery_codes)");
  });
});
