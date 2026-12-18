/// <reference types="jest" />
import fs from "node:fs";
import path from "node:path";
import { scrubBreadcrumb, scrubEvent, scrubTransaction, stripQuery, redact } from "@/lib/sentryScrub";
import { readSource } from "./helpers/contractAssertions";

describe("scrubEvent", () => {
  test("drops the email, keeps the id", () => {
    const e = scrubEvent({ user: { id: "u1", email: "a@b.co", username: "x" } });
    expect(e.user).toEqual({ id: "u1" });
    expect(scrubEvent({ user: { email: "a@b.co" } }).user).toBeUndefined();
  });
  test("drops request bodies, cookies, auth headers and query strings", () => {
    const e = scrubEvent({
      request: {
        data: { amount: 5 },
        cookies: { a: "b" },
        url: "https://x.test/p?token=abc",
        headers: { Authorization: "Bearer z", Cookie: "c=1", Accept: "*/*" },
      },
    });
    expect(e.request?.data).toBeUndefined();
    expect(e.request?.cookies).toBeUndefined();
    expect(e.request?.url).toBe("https://x.test/p");
    expect(e.request?.headers).toEqual({ Accept: "*/*" });
  });
  test("drops console breadcrumbs and strips urls in the others", () => {
    const e = scrubEvent({
      breadcrumbs: [
        { category: "console", data: { arguments: ["salary changed: 50000"] } },
        { category: "fetch", data: { url: "/api/x?email=a@b.co" } },
      ],
    });
    expect(e.breadcrumbs).toEqual([{ category: "fetch", data: { url: "/api/x" } }]);
    expect(scrubBreadcrumb({ category: "console" })).toBeNull();
  });
  test("redacts secret keys in extra", () => {
    expect(redact({ amount: 1, ok: 2, nested: { salary: 3, fine: 4 } })).toEqual({ ok: 2, nested: { fine: 4 } });
    expect(stripQuery("/a?b=1")).toBe("/a");
  });
});

describe("navigation breadcrumbs and transactions", () => {
  test("from and to lose their query string", () => {
    const c = scrubBreadcrumb({
      category: "navigation",
      data: { from: "/home?x=1", to: "/auth/reset-password?token=abc#frag" },
    });
    expect(c?.data).toEqual({ from: "/home", to: "/auth/reset-password" });
  });
  test("the fragment goes too", () => {
    expect(stripQuery("/a#t=1")).toBe("/a");
  });
  test("a transaction loses the token in its name, url and spans", () => {
    const e = scrubTransaction({
      transaction: "/auth/reset-password?token=abc",
      request: { url: "https://x.test/auth/reset-password?token=abc" },
      breadcrumbs: [{ category: "navigation", data: { to: "/auth/reset-password?token=abc" } }],
      spans: [
        { description: "GET /api/x?email=a@b.co", data: { url: "/api/x?email=a@b.co", "http.query": "email=a@b.co" } },
      ],
    });
    expect(e.transaction).toBe("/auth/reset-password");
    expect(e.request?.url).toBe("https://x.test/auth/reset-password");
    expect(e.breadcrumbs?.[0].data?.to).toBe("/auth/reset-password");
    expect(e.spans?.[0].description).toBe("GET /api/x");
    expect(e.spans?.[0].data).toEqual({ url: "/api/x" });
  });
  test("all three configs keep database query data off", () => {
    expect(readSource("instrumentation-client.ts")).toContain("databaseQueryData: false");
    for (const f of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
      expect(fs.readFileSync(path.join(process.cwd(), f), "utf8")).toContain("databaseQueryData: false");
    }
  });
  test("all three configs scrub transactions", () => {
    expect(readSource("instrumentation-client.ts")).toContain("beforeSendTransaction: (event) => scrubTransaction(event)");
    for (const f of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
      expect(fs.readFileSync(path.join(process.cwd(), f), "utf8")).toContain("beforeSendTransaction: (event) => scrubTransaction(event)");
    }
  });
  test("the reset page keeps the token in state and clears the address bar", () => {
    const src = readSource("app/auth/reset-password/page.tsx");
    expect(src).toContain('const [token] = useState(() => searchParams.get("token") ?? "");');
    expect(src).toContain("window.history.replaceState(");
    expect(src.indexOf("useState(() => searchParams.get")).toBeLessThan(src.indexOf("replaceState"));
  });
});

describe("Sentry is wired for Next 16", () => {
  test("the client config moved to instrumentation-client", () => {
    expect(fs.existsSync(path.join(process.cwd(), "sentry.client.config.ts"))).toBe(false);
    const src = readSource("instrumentation-client.ts");
    expect(src).toContain("dataCollection");
    expect(src).toContain("beforeSend");
    expect(src).toContain("maskAllText: true");
    expect(src).toContain("onRouterTransitionStart");
  });
  test("server and edge start from instrumentation and scrub", () => {
    const src = readSource("instrumentation.ts");
    expect(src).toContain("captureRequestError");
    expect(src).toContain("sentry.server.config");
    expect(src).toContain("sentry.edge.config");
    for (const f of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
      const s = fs.readFileSync(path.join(process.cwd(), f), "utf8");
      expect(s).toContain("dataCollection");
      expect(s).toContain("beforeSend");
    }
  });
  test("global-error reports the error, and the tunnel and CSP are set", () => {
    expect(readSource("app/global-error.tsx")).toContain("Sentry.captureException");
    expect(fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8")).toContain('tunnelRoute: "/monitoring"');
    expect(readSource("lib/server/csp.ts")).toContain("https://*.ingest.us.sentry.io");
  });
});
