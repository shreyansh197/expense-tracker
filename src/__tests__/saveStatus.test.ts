/// <reference types="jest" />
import { agoText, saveLine } from "@/hooks/useSaveStatus";
import { isPermanentFailure, isStuck, REJECT_LIMIT, STUCK_AFTER_MS } from "@/lib/syncEngine";
import { readSource } from "./helpers/contractAssertions";

const NOW = Date.UTC(2026, 11, 9, 12);

describe("the one quiet line on You", () => {
  test("all saved, with when", () => {
    expect(saveLine({ pending: 0, stuck: 0, lastSyncedAt: NOW - 4 * 60_000, online: true }, NOW)).toEqual({ text: "All saved · synced 4 min ago", tone: "ok" });
    expect(saveLine({ pending: 0, stuck: 0, lastSyncedAt: 0, online: true }, NOW).text).toBe("All saved");
  });
  test("sending, or waiting when offline", () => {
    expect(saveLine({ pending: 3, stuck: 0, lastSyncedAt: 0, online: true }, NOW).text).toBe("3 changes sending");
    expect(saveLine({ pending: 1, stuck: 0, lastSyncedAt: 0, online: false }, NOW).text).toBe("1 change waiting to send");
  });
  test("points at the note when something needs a person", () => {
    expect(saveLine({ pending: 2, stuck: 1, lastSyncedAt: 0, online: true }, NOW).tone).toBe("look");
  });
  test("ago reads like a person would say it", () => {
    expect(agoText(NOW - 10_000, NOW)).toBe("just now");
    expect(agoText(NOW - 2 * 3600_000, NOW)).toBe("2 h ago");
  });
  test("is on the You page, polite, under Your data", () => {
    const you = readSource("components/you/YouScreen.tsx");
    expect(you).toContain("saveLine(useSaveStatus())");
    expect(you).toContain('role="status"');
  });
});

describe("when a change is put in front of the user", () => {
  test("only refusals are permanent; the network's and the server's trouble are not", () => {
    for (const s of [400, 409, 413, 422]) expect(isPermanentFailure(s)).toBe(true);
    for (const s of [401, 403, 408, 429, 500, 502, 503, undefined]) expect(isPermanentFailure(s)).toBe(false);
  });
  test("refused REJECT_LIMIT times, or waiting over a day while online", () => {
    expect(isStuck({ rejections: REJECT_LIMIT, attempts: 3, createdAt: NOW }, NOW, true)).toBe(true);
    expect(isStuck({ rejections: REJECT_LIMIT - 1, attempts: 50, createdAt: NOW - 1000 }, NOW, true)).toBe(false);
    expect(isStuck({ attempts: 9, createdAt: NOW - STUCK_AFTER_MS - 1 }, NOW, true)).toBe(true);
    // Offline for a week is not stuck — the offline bar already says it is waiting.
    expect(isStuck({ attempts: 900, createdAt: NOW - 7 * STUCK_AFTER_MS }, NOW, false)).toBe(false);
    // Never tried yet is not stuck either.
    expect(isStuck({ attempts: 0, createdAt: NOW - 2 * STUCK_AFTER_MS }, NOW, true)).toBe(false);
  });
  test("the banner says the calm thing first, and leads with Try again", () => {
    const b = readSource("components/sync/SyncDeadLetterBanner.tsx");
    expect(b).toContain("couldn't be saved to your account");
    expect(b).toContain("still safe on this phone");
    // Letting go lives in the list, per change — never beside Try again in the bar.
    const bar = b.slice(b.indexOf('data-testid="sync-dead-letter-toggle"'), b.indexOf("{expanded && ("));
    expect(bar).toContain("Try again");
    expect(bar).not.toContain("Let go");
  });
  test("a refusal reaches Sentry once, with its kind and reason — never its contents", () => {
    const s = readSource("lib/syncEngine.ts");
    expect(s).toContain('Sentry.captureMessage("sync.mutation.rejected"');
    expect(s).toContain("if (permanent && rejections === 1) firstRejections.push");
    const report = s.slice(s.indexOf('Sentry.captureMessage("sync.mutation.rejected"'), s.indexOf("} catch { /* reporting must never break sync */ }"));
    expect(report).not.toMatch(/m\.data|amount/);
  });
});
