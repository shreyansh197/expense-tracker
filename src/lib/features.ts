/**
 * What the app can do, said once: the scenes of the opening story.
 *
 * A new person watches it on their first sign-in, before they are asked
 * anything; after that it lives in You → "What's in ExpenStream", to watch
 * again whenever they like. Nothing else in the app nags about features.
 *
 * Whether this device has shown it is kept on the device: it is about this
 * person learning the app here, not about the workspace.
 */

export type FeatureKey = "number" | "ask" | "wish" | "hadchose" | "import" | "card" | "year";

export interface Feature {
  key: FeatureKey;
  /** What it is called — pencilled in as the story's heading. */
  title: string;
  /** What you get from it, in a few words — the line under its scene. */
  short: string;
}

export const FEATURES: readonly Feature[] = [
  { key: "number", title: "One number a day", short: "What is yours to spend today." },
  { key: "ask", title: "Should I?", short: "Ask the month before you buy." },
  { key: "wish", title: "A wishlist that waits", short: "Give it a week, then save for it a month at a time." },
  { key: "hadchose", title: "Had to, or chose to", short: "Bills on one side. You on the other." },
  { key: "import", title: "Bring in a statement", short: "Your bank's CSV fills the gaps." },
  { key: "card", title: "Close the month on one card", short: "Where it went, on one card to keep." },
  { key: "year", title: "Your year on paper", short: "Twelve months, torn off one by one." },
];

/** Set once this device has shown the story to whoever signed in. */
export const STORY_SEEN_KEY = "expenstream-story-seen";
export const STORY_EVENT = "es:story-seen";

export function readStorySeen(): boolean {
  try {
    return localStorage.getItem(STORY_SEEN_KEY) !== null;
  } catch {
    return true; // no storage: don't keep showing it
  }
}

export function markStorySeen() {
  try {
    localStorage.setItem(STORY_SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(STORY_EVENT));
}

export function subscribeStorySeen(onChange: () => void) {
  window.addEventListener(STORY_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(STORY_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
