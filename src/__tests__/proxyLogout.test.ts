/// <reference types="jest" />

/** Sign-out must get past the request filter with only the refresh cookie. */

import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const call = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://localhost${path}`, { method: "POST", headers }));

test("logout is reachable with no Authorization header", () => {
  const res = call("/api/auth/logout", { cookie: "refresh_token=abc" });
  expect(res.status).toBe(200); // passed through, not 401
});

test("other protected routes still need a Bearer token", () => {
  expect(call("/api/sessions").status).toBe(401);
  expect(call("/api/auth/delete-account").status).toBe(401);
});
