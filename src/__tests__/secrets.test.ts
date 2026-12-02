/// <reference types="jest" />

import { hasValidCronSecret, safeEqual } from "@/lib/server/secrets";

describe("cron secret checks", () => {
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  test("safeEqual compares correctly regardless of length", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "x")).toBe(false);
  });

  test("accepts the secret via Bearer or X-Cron-Secret", () => {
    process.env.CRON_SECRET = "s3cret-value";
    expect(hasValidCronSecret(new Headers({ authorization: "Bearer s3cret-value" }))).toBe(true);
    expect(hasValidCronSecret(new Headers({ "x-cron-secret": "s3cret-value" }))).toBe(true);
  });

  test("rejects wrong, empty and missing secrets", () => {
    process.env.CRON_SECRET = "s3cret-value";
    expect(hasValidCronSecret(new Headers({ authorization: "Bearer nope" }))).toBe(false);
    expect(hasValidCronSecret(new Headers({ authorization: "Bearer " }))).toBe(false);
    expect(hasValidCronSecret(new Headers({ authorization: "s3cret-value" }))).toBe(false);
    expect(hasValidCronSecret(new Headers())).toBe(false);
  });

  test("fails closed when CRON_SECRET is not configured", () => {
    delete process.env.CRON_SECRET;
    expect(hasValidCronSecret(new Headers({ authorization: "Bearer undefined" }))).toBe(false);
    expect(hasValidCronSecret(new Headers({ "x-cron-secret": "" }))).toBe(false);
  });
});
