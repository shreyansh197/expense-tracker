import { resolveVapidSubject, DEFAULT_VAPID_SUBJECT } from "@/lib/server/vapid";

describe("resolveVapidSubject", () => {
  test("prefers VAPID_SUBJECT, the name the production checklist documents", () => {
    expect(resolveVapidSubject({ VAPID_SUBJECT: "mailto:ops@x.app", VAPID_EMAIL: "other@x.app" })).toBe("mailto:ops@x.app");
  });

  test("falls back to VAPID_EMAIL and adds the mailto: scheme", () => {
    expect(resolveVapidSubject({ VAPID_EMAIL: "ops@x.app" })).toBe("mailto:ops@x.app");
  });

  test("strips a Resend-style display name from EMAIL_FROM", () => {
    expect(resolveVapidSubject({ EMAIL_FROM: "ExpenStream <noreply@x.app>" })).toBe("mailto:noreply@x.app");
    expect(resolveVapidSubject({ VAPID_SUBJECT: "mailto:ExpenStream <noreply@x.app>" })).toBe("mailto:noreply@x.app");
  });

  test("keeps an https: subject as is", () => {
    expect(resolveVapidSubject({ VAPID_SUBJECT: "https://expenstream.app" })).toBe("https://expenstream.app");
  });

  test("uses the default when nothing usable is set", () => {
    expect(resolveVapidSubject({})).toBe(DEFAULT_VAPID_SUBJECT);
    expect(resolveVapidSubject({ VAPID_EMAIL: "not-an-email" })).toBe(DEFAULT_VAPID_SUBJECT);
  });

  test("every result is accepted by web-push", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const webpush = require("web-push");
    const keys = webpush.generateVAPIDKeys();
    for (const env of [{ EMAIL_FROM: "ExpenStream <noreply@x.app>" }, { VAPID_EMAIL: "ops@x.app" }, {}]) {
      expect(() => webpush.setVapidDetails(resolveVapidSubject(env), keys.publicKey, keys.privateKey)).not.toThrow();
    }
  });
});
