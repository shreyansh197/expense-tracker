/**
 * What the app can do, said once.
 *
 * The first run opens on these, played as a short story of scenes, so a
 * new person knows what they are getting before they are asked anything. After that, Today carries a
 * small "Things to try" slip that ticks each one off by itself the first
 * time it is used — no tour to sit through, nothing to dismiss one by one.
 *
 * Kept on the device: it is about this person learning this app here, not
 * about the workspace.
 */

export type DiscoverKey = "ask" | "wish" | "import" | "hadchose" | "card" | "year";

export interface Feature {
  key: DiscoverKey | "number";
  /** What it is called. */
  title: string;
  /** What you get from it, in a few words — the line under its scene in the opening story. */
  short: string;
  /** How to try it — for Today's slip. Absent for the number, which Today already is. */
  how?: string;
}

export const FEATURES: readonly Feature[] = [
  {
    key: "number",
    title: "One number a day",
    short: "What is yours to spend today.",
  },
  {
    key: "ask",
    title: "Should I?",
    short: "Ask the month before you buy.",
    how: "Tap +, type the price, then Should I?",
  },
  {
    key: "wish",
    title: "A wishlist that waits",
    short: "Each want shows the month it fits.",
    how: "Add something you have been eyeing",
  },
  {
    key: "hadchose",
    title: "Had to, or chose to",
    short: "Bills on one side. You on the other.",
    how: "Month splits the two for you",
  },
  {
    key: "import",
    title: "Bring in a statement",
    short: "Your bank's CSV fills the gaps.",
    how: "Data → Import a bank statement",
  },
  {
    key: "card",
    title: "Close the month on one card",
    short: "Where it went, on one card to keep.",
    how: "Open last month's card from Month",
  },
  {
    key: "year",
    title: "Your year on paper",
    short: "Twelve months, torn off one by one.",
    how: "See the year so far",
  },
];

/** The ones Today's slip offers, in order. */
export const TRY_KEYS: readonly DiscoverKey[] = ["ask", "wish", "hadchose", "import", "card", "year"];

export interface DiscoverState {
  done: DiscoverKey[];
  /** Closed for good with its ×. */
  off: boolean;
}

export const DISCOVER_KEY = "expenstream-discover";
export const DISCOVER_EVENT = "es:discover";

const EMPTY: DiscoverState = { done: [], off: false };

export function parseDiscover(raw: string | null): DiscoverState {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw) as Partial<DiscoverState>;
    const done = Array.isArray(v.done) ? v.done.filter((k): k is DiscoverKey => (TRY_KEYS as readonly string[]).includes(k as string)) : [];
    return { done: [...new Set(done)], off: v.off === true };
  } catch {
    return EMPTY;
  }
}

/** The next few to show, not yet tried. */
export function nextToTry(state: DiscoverState, count = 3): DiscoverKey[] {
  return TRY_KEYS.filter((k) => !state.done.includes(k)).slice(0, count);
}

export function featureFor(key: DiscoverKey): Feature {
  return FEATURES.find((f) => f.key === key) as Feature;
}

function read(): string | null {
  try {
    return localStorage.getItem(DISCOVER_KEY);
  } catch {
    return null;
  }
}

function write(state: DiscoverState) {
  try {
    localStorage.setItem(DISCOVER_KEY, JSON.stringify(state));
  } catch {
    /* private mode: the slip just keeps offering it */
  }
  window.dispatchEvent(new Event(DISCOVER_EVENT));
}

/** Tick one off: called where the feature is actually used. Cheap and idempotent. */
export function markDiscovered(key: DiscoverKey) {
  if (typeof window === "undefined") return;
  const state = parseDiscover(read());
  if (state.done.includes(key)) return;
  write({ ...state, done: [...state.done, key] });
}

/** The slip's ×: never offer them again on this device. */
export function closeDiscover() {
  write({ ...parseDiscover(read()), off: true });
}

/** From You → "What's in ExpenStream": offer them again. */
export function reopenDiscover() {
  write({ ...parseDiscover(read()), off: false });
}

export function subscribeDiscover(onChange: () => void) {
  window.addEventListener(DISCOVER_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DISCOVER_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const readDiscover = read;
