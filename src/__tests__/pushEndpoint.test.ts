/// <reference types="jest" />

import { isAllowedPushEndpoint } from "@/lib/server/pushEndpoint";

describe("isAllowedPushEndpoint", () => {
  test.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/xyz",
    "https://web.push.apple.com/QAbc",
    "https://db5p.notify.windows.com/?token=abc",
    "https://fcm.googleapis.com:443/fcm/send/abc",
  ])("accepts real push-service endpoint %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  test.each([
    ["internal IP", "https://10.0.0.5/x"],
    ["loopback", "https://localhost/x"],
    ["metadata service", "https://169.254.169.254/latest/meta-data"],
    ["internal port on a real host", "https://fcm.googleapis.com:6379/x"],
    ["plain http", "http://fcm.googleapis.com/fcm/send/abc"],
    ["credentials in URL", "https://user:pw@fcm.googleapis.com/x"],
    ["look-alike suffix", "https://evilfcm.googleapis.com.attacker.io/x"],
    ["look-alike prefix", "https://notfcm.googleapis.com/x"],
    ["userinfo trick", "https://fcm.googleapis.com@attacker.io/x"],
    ["non-URL", "not a url"],
    ["oversized", `https://fcm.googleapis.com/${"a".repeat(2100)}`],
  ])("rejects %s", (_name, endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });
});
