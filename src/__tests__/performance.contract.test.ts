/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";
import { readSource } from "./helpers/contractAssertions";

const root = path.join(__dirname, "..", "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
  dependencies: Record<string, string>;
  scripts: Record<string, string>;
};
const nextConfig = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");

describe("performance: what the audit put in place", () => {
  test("the sync upload reads what exists once per table, not once per change", () => {
    const commit = readSource("app/api/sync/commit/route.ts");
    expect(commit).toContain("prisma.expense.findMany({ where: { id: { in: expenseIds } }");
    expect(commit).toContain("prisma.businessLedger.findMany({ where: { id: { in: uniqueLedgerIds } }");
    expect(commit).toContain("prisma.businessPayment.findMany({ where: { id: { in: paymentIds } }");
    expect(commit).not.toMatch(/await prisma\.(expense|businessLedger|businessPayment)\.(findUnique|findFirst)\(/);
  });

  test("calls to outside services give up instead of hanging", () => {
    expect(readSource("app/api/auth/google/callback/route.ts").match(/signal: AbortSignal\.timeout\(GOOGLE_TIMEOUT_MS\)/g)).toHaveLength(2);
    expect(readSource("lib/server/pushDispatcher.ts")).toContain("{ TTL: 3600, timeout: 10_000 }");
    expect(readSource("lib/server/email.ts")).toContain("withTimeout(resend.emails.send(");
  });

  test("the reset email is sent after the response, which also stops it timing-leaking accounts", () => {
    const route = readSource("app/api/auth/forgot-password/route.ts");
    expect(route).toMatch(/after\(async \(\) => \{\s*try \{\s*await sendPasswordResetEmail/);
    // The only send is the one inside after().
    expect(route.match(/sendPasswordResetEmail\(/g)).toHaveLength(1);
  });

  test("packages nothing imported are gone", () => {
    for (const gone of ["tesseract.js", "framer-motion", "lucide-react", "@visx/shape", "@visx/scale", "@visx/group"]) {
      expect(pkg.dependencies[gone]).toBeUndefined();
    }
  });

  test("only the paper design's fonts load, and nothing preconnects to a font host", () => {
    const layout = readSource("app/layout.tsx");
    expect(layout).toContain('import { Archivo, Caveat, Geist, Geist_Mono } from "next/font/google";');
    // the pencil face is only fetched by the screen that uses it
    expect(layout.slice(layout.indexOf("const caveat"))).toContain("preload: false");
    expect(layout).not.toContain("fonts.googleapis.com");
  });

  test("the React Compiler is on", () => {
    expect(nextConfig).toContain("reactCompiler: true,");
  });

  test("a slow-phone check exists and throttles like Lighthouse mobile", () => {
    expect(pkg.scripts["perf:slow"]).toBe("node scripts/slow-device-check.mjs");
    const script = fs.readFileSync(path.join(root, "scripts", "slow-device-check.mjs"), "utf8");
    expect(script).toContain("const CPU_SLOWDOWN = 4;");
    expect(script).toContain("latency: 150");
  });

  test("long months: the search filter trails the typing, the avatar loads lazily", () => {
    expect(readSource("components/month/MonthReceipt.tsx")).toContain("const deferredQuery = useDeferredValue(query);");
    expect(readSource("components/you/PhotoMount.tsx")).toContain('loading="lazy" decoding="async"');
  });
});
