/// <reference types="jest" />
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

test("page requests get unique nonces and no inline script or CDN allowance", () => {
  const request = () => new NextRequest("http://localhost/", {
    headers: { "x-nonce": "attacker-controlled" },
  });
  const first = proxy(request());
  const second = proxy(request());
  const csp = first.headers.get("Content-Security-Policy")!;
  const scripts = csp.split(";").find((part) => part.trim().startsWith("script-src"))!;
  expect(scripts).toContain("'nonce-");
  expect(scripts).toContain("'strict-dynamic'");
  expect(scripts).not.toContain("'unsafe-inline'");
  expect(scripts).not.toContain("cdn.jsdelivr.net");
  expect(csp).not.toContain("attacker-controlled");
  expect(second.headers.get("Content-Security-Policy")).not.toBe(csp);
});

test("protected API routes still reject missing bearer tokens", () => {
  expect(proxy(new NextRequest("http://localhost/api/sync/changes")).status).toBe(401);
  expect(proxy(new NextRequest("http://localhost/api/auth/login")).status).toBe(200);
});
