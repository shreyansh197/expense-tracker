/// <reference types="jest" />

// The route must never look anyone up. If it reaches the database, fail loudly.
const mockPrisma = new Proxy({}, { get: () => { throw new Error("login-options must not touch the database"); } });
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/server/webauthn", () => ({ getWebAuthnConfig: () => ({ rpID: "expenstream.test", origin: "https://expenstream.test" }) }));

import * as fs from "fs";
import * as path from "path";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/passkey/login-options/route";

const call = (body: unknown) =>
  POST(new NextRequest("https://expenstream.test/api/auth/passkey/login-options", { method: "POST", body: JSON.stringify(body) }));

/** Everything except the per-request random challenge. */
const shape = async (res: Response) => {
  const json = await res.json();
  delete json.challenge;
  return json;
};

describe("POST /api/auth/passkey/login-options — no account enumeration", () => {
  test("answers identically for an email with an account, one without, and none", async () => {
    // Real @simplewebauthn/server; only the database and RP config are mocked.
    const known = await shape(await call({ email: "owner@expenstream.test" }));
    const unknown = await shape(await call({ email: "nobody-here@example.com" }));
    const none = await shape(await call({}));
    expect(unknown).toEqual(known);
    expect(none).toEqual(known);
  });

  test("never sends a credential list (usernameless sign-in)", async () => {
    const options = await (await call({ email: "owner@expenstream.test" })).json();
    expect(options.allowCredentials ?? []).toEqual([]);
    expect(options.rpId).toBe("expenstream.test");
    expect(typeof options.challenge).toBe("string");
  });

  test("still sets the short-lived challenge cookie", async () => {
    const res = await call({});
    expect(res.headers.get("set-cookie")).toMatch(/webauthn_challenge=.+; .*HttpOnly/i);
  });

  test("still rejects malformed bodies", async () => {
    expect((await call({ email: "not-an-email" })).status).toBe(400);
  });

  test("registration requires discoverable passkeys, so every passkey can sign in this way", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../app/api/auth/passkey/register-options/route.ts"), "utf-8");
    expect(src).toContain('residentKey: "required"');
  });
});
