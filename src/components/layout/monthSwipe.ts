/**
 * Who owns a sideways drag.
 *
 * The app shell turns a left-right swipe into a change of month, but the
 * page is full of things that read one themselves: strips of chips you
 * scroll, a month bar you scrub, rows you swipe to delete. The shell has
 * to let go of those, and it cannot be left to the child to stop — the
 * shell listens for touch events and the children handle pointer ones,
 * which are separate streams, so stopping propagation on one says
 * nothing to the other.
 *
 * Kept out of AppShell so it can be tested on its own: everything else
 * in that file drags half the app in with it.
 */

/** The little of an element this needs, so a test can stand one up. */
interface Sideways {
  closest(selector: string): unknown;
  scrollWidth: number;
  clientWidth: number;
  parentElement: Sideways | null;
}

/** Event targets are not always elements — the document is not. */
function asElement(value: unknown): Sideways | null {
  return value && typeof (value as Sideways).closest === "function" ? (value as Sideways) : null;
}

/**
 * True when something between `target` and `root` handles left-right
 * drags, and the month swipe should keep out of it.
 *
 * Marked by hand with `data-no-month-swipe` for the ones that read a
 * drag without scrolling. Anything that scrolls sideways is found on its
 * own, so a new strip of chips does not have to remember to opt out.
 */
export function ownsSideways(target: unknown, root: unknown): boolean {
  let el = asElement(target);
  if (el?.closest("[data-no-month-swipe], .es-scroll")) return true;
  while (el && (el as unknown) !== root) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const style =
        typeof getComputedStyle === "function"
          ? getComputedStyle(el as unknown as Element)
          : null;
      if (style?.overflowX === "auto" || style?.overflowX === "scroll") return true;
    }
    el = asElement(el.parentElement);
  }
  return false;
}
