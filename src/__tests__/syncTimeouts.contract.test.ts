/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

jest.mock("@/lib/authClient", () => ({
  authFetch: jest.fn(),
  getActiveWorkspaceId: () => null,
  isAuthenticated: () => false,
  subscribeAuth: () => () => {},
}));
jest.mock("@/lib/supabase", () => ({
  supabase: { channel: () => ({ on: () => ({ subscribe: () => {} }), unsubscribe: () => {} }), removeChannel: () => {} },
}));
jest.mock("@/lib/crypto", () => ({
  encryptJSON: jest.fn(), decryptJSON: jest.fn(), hasEncryptionKey: () => false,
}));
jest.mock("@sentry/nextjs", () => ({ captureException: jest.fn(), setUser: jest.fn() }));

import "fake-indexeddb/auto";
import { nextPollDelay } from "@/lib/syncEngine";

const JUST_NOW = 0;
const LONG_AGO = 10 * 60_000;

/** The schedule itself, run rather than read. */
describe("the poll schedule", () => {
  test("a recent mutation holds the fast poll however quiet it is", () => {
    expect(nextPollDelay(JUST_NOW, 0, 0)).toBe(3_000);
    expect(nextPollDelay(JUST_NOW, 9, 0)).toBe(3_000);
  });

  test("quiet polls stretch it, to a floor of two minutes", () => {
    expect(nextPollDelay(LONG_AGO, 0, 0)).toBe(10_000);
    expect(nextPollDelay(LONG_AGO, 1, 0)).toBe(20_000);
    expect(nextPollDelay(LONG_AGO, 2, 0)).toBe(40_000);
    expect(nextPollDelay(LONG_AGO, 3, 0)).toBe(80_000);
    expect(nextPollDelay(LONG_AGO, 4, 0)).toBe(120_000);
    expect(nextPollDelay(LONG_AGO, 40, 0)).toBe(120_000);
  });

  test("an hour idle is 30 polls an hour, where it used to be 360", () => {
    // The first five are the ramp; after that it is one every two minutes.
    const ramp = [0, 1, 2, 3].reduce((n, q) => n + nextPollDelay(LONG_AGO, q, 0), 0);
    expect(ramp).toBe(150_000);
    const rest = 3_600_000 - ramp;
    expect(4 + Math.floor(rest / nextPollDelay(LONG_AGO, 4, 0))).toBe(32);
    expect(3_600_000 / 10_000).toBe(360);
  });

  test("an error never makes it ask sooner", () => {
    // The error cap is 60s and the idle poll now stretches past it, so the
    // old `min(delay * 2^n, 60s)` turned a two-minute wait into one minute
    // at the exact moment the server was struggling.
    expect(nextPollDelay(LONG_AGO, 4, 1)).toBe(120_000);
    expect(nextPollDelay(LONG_AGO, 4, 3)).toBe(120_000);
    // Where there is room under the cap it still backs off.
    expect(nextPollDelay(JUST_NOW, 0, 2)).toBe(12_000);
    expect(nextPollDelay(LONG_AGO, 0, 3)).toBe(60_000);
  });
});

/**
 * The sync engine's three network budgets, and how a blown one is reported.
 *
 * `next dev` compiles an API route on its first request and bills the compile
 * to that request — `/api/sync/changes` has been measured at 20–35s cold. Every
 * fetch in here has to survive that in development without the budgets being
 * loosened for the users who actually have to wait.
 */
describe("sync network budgets", () => {
  const sync = readSource("lib/syncEngine.ts");

  test("every sync fetch goes through the one helper", () => {
    // A bare AbortSignal.timeout is a budget that nobody scaled.
    expect(sync).not.toContain("AbortSignal.timeout(15_000)");
    expect(sync).not.toContain("AbortSignal.timeout(30_000)");
    expect(sync).not.toContain("AbortSignal.timeout(10_000)");
    expect(sync).toContain("function netTimeout(");
    expect(sync.match(/netTimeout\(/g)?.length).toBe(4); // the definition + three calls
  });

  test("the master outlasts the work it wraps", () => {
    // It used to be a flat 60s around a push (30s) and a full pull (45s)
    // run back to back, so a slow sync was always reported as a master
    // timeout rather than as the one request that was slow. In
    // development, where the leaf budgets are scaled, it fired every time.
    expect(sync).toContain("const MASTER_MS = PUSH_MS + PULL_FULL_MS + 30_000");
    expect(sync).toContain("scaled(MASTER_MS)");
    expect(sync).not.toContain('"Sync master timeout (60s)"');
    // And the timer is cleared, or every poll leaves one pending.
    expect(sync).toContain("clearTimeout(masterTimer)");
  });

  test("the idle poll backs off, and anything that wakes the app resets it", () => {
    // A fixed 10s idle poll is six requests a minute from every open tab,
    // almost all answered "nothing". Cross-device changes arrive on the
    // broadcast channel; the poll is only the net under a missed one.
    expect(sync).toContain("nextPollDelay(Date.now() - _lastMutationAt, _quietPulls, _consecutiveErrors, _realtimeLive)");
    expect(sync).toContain("_quietPulls += 1");
    // Reset by: a broadcast, coming back online, the tab being looked at,
    // a cross-tab message, and switching workspace.
    // …and the realtime channel dropping, which puts the fast poll back.
    expect(sync.match(/_wakePoll\(\)/g)?.length).toBe(7); // the definition + six wakes
  });

  test("development gets the slack, production does not", () => {
    expect(sync).toContain('process.env.NODE_ENV === "development" ? 4 : 1');
    expect(sync).toContain("ms * TIMEOUT_SCALE");
  });

  test("a full sync is given longer than an incremental one", () => {
    // It downloads the whole history and used to carry the smallest
    // budget of the three.
    expect(sync).toContain("netTimeout(useFullSync ? PULL_FULL_MS : PULL_MS)");
    expect(sync).toContain("const PULL_FULL_MS = 45_000");
    expect(sync).toContain("const PULL_MS = 15_000");
  });

  test("a timeout is warned about, not filed as an error", () => {
    // syncErr reports to Sentry. A tunnel is not a bug, and a few
    // thousand TimeoutErrors bury the ones that are.
    expect(sync).toContain("function isNetworkBlip(");
    expect(sync).toContain('err.name === "TimeoutError" || err.name === "AbortError"');
    expect(sync.match(/isNetworkBlip\(err\) \? syncWarn : syncErr/g)?.length).toBe(2);
    // Narrow on purpose: these catch blocks also wrap the merge, where a
    // TypeError is a real fault and has to keep reaching Sentry.
    expect(sync).not.toContain('err.name === "TypeError"');
  });

  test("the failure is still recorded and still retried", () => {
    // Only the severity changes — a quieter log must not become a
    // swallowed mutation.
    expect(sync).toContain('_recordFailure("pull"');
    expect(sync).toContain('_recordFailure("push"');
    expect(sync).toContain("_recordBatchFailure(batch, undefined, err)");
  });
});

describe("polling while the realtime channel is live", () => {
  test("a recent change no longer means polling every 3 s: the broadcast covers it", () => {
    expect(nextPollDelay(0, 0, 0, true)).toBe(10_000);
    expect(nextPollDelay(0, 4, 0, true)).toBe(120_000);
  });
  test("without the channel, the fast poll is unchanged", () => {
    expect(nextPollDelay(0, 0, 0, false)).toBe(3_000);
  });
});
