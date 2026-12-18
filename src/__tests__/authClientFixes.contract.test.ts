/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

describe("auth client fixes", () => {
  const auth = readSource("components/providers/AuthProvider.tsx");

  test("register and login do not read a user that is not there", () => {
    expect(auth).toContain("!data?.user");
    expect(auth).toContain("That email may already have an account");
  });
  test("Sentry gets the user id only, never the email", () => {
    expect(auth).toContain("Sentry.setUser({ id: state.user.id })");
    expect(auth).not.toContain("email: state.user.email");
  });
  test("the sign-in form shows an error instead of a dead button", () => {
    expect(readSource("components/welcome/SignInScreen.tsx")).toContain('catch {\n      setError("Something went wrong. Please try again.");');
  });
  test("the CAPTCHA token is read from the raw body", () => {
    const src = readSource("app/api/auth/register/route.ts");
    expect(src).toContain('(body as Record<string, unknown>)?.captchaToken');
    expect(src).not.toContain("parsed.data as Record<string, unknown>");
  });
  test("the Google refresh token stays in the cookie", () => {
    const cb = readSource("app/api/auth/google/callback/route.ts");
    const payload = cb.slice(cb.indexOf("const tempPayload"), cb.indexOf("oauthCompletionResponse"));
    expect(payload).not.toContain("refreshToken:");
    expect(cb).toContain("setRefreshTokenCookie(res, result.refreshTokenRaw)");
    expect(readSource("app/api/auth/google/exchange/route.ts")).not.toContain("refreshToken");
  });
});
