import { ownsSideways } from "@/components/layout/monthSwipe";

/**
 * Standing in for an element: `closest` walks up looking for a node that
 * claims one of the selector's parts, which is all the real one is asked
 * to do here.
 */
interface Node {
  claims: string[];
  scrollWidth: number;
  clientWidth: number;
  parentElement: Node | null;
  closest(selector: string): Node | null;
}

function node(claims: string[] = [], scrollWidth = 0, clientWidth = 0): Node {
  const self: Node = {
    claims,
    scrollWidth,
    clientWidth,
    parentElement: null,
    closest(selector) {
      const parts = selector.split(",").map((s) => s.trim());
      let at: Node | null = self;
      while (at) {
        if (at.claims.some((c) => parts.includes(c))) return at;
        at = at.parentElement;
      }
      return null;
    },
  };
  return self;
}

/** Innermost first; returns the leaf. */
function stack(...nodes: Node[]): Node {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].parentElement = nodes[i + 1];
  return nodes[0];
}

describe("who owns a sideways drag", () => {
  test("plain page content leaves it to the month swipe", () => {
    const root = node();
    const leaf = stack(node(), node(), root);
    expect(ownsSideways(leaf, root)).toBe(false);
  });

  test("a row that swipes for itself keeps the gesture", () => {
    const root = node();
    const leaf = stack(node(), node(["[data-no-month-swipe]"]), root);
    expect(ownsSideways(leaf, root)).toBe(true);
  });

  test("so does a strip of chips you scroll sideways", () => {
    const root = node();
    const leaf = stack(node(), node([".es-scroll"]), root);
    expect(ownsSideways(leaf, root)).toBe(true);
  });

  test("and anything else that scrolls sideways, unmarked", () => {
    const style = { overflowX: "auto" };
    (globalThis as unknown as { getComputedStyle: () => typeof style }).getComputedStyle = () => style;
    try {
      const root = node();
      // Wider than it shows: a scroller, whoever wrote it.
      const leaf = stack(node(), node([], 500, 300), root);
      expect(ownsSideways(leaf, root)).toBe(true);
      // Same markup, nothing to scroll.
      expect(ownsSideways(stack(node(), node([], 300, 300), node()), root)).toBe(false);
    } finally {
      delete (globalThis as unknown as { getComputedStyle?: unknown }).getComputedStyle;
    }
  });

  test("the search stops at the shell, not at the document", () => {
    // The scroller is OUTSIDE the main element, so it is not between the
    // finger and the page and must not count.
    const style = { overflowX: "auto" };
    (globalThis as unknown as { getComputedStyle: () => typeof style }).getComputedStyle = () => style;
    try {
      const root = node();
      const outside = node([], 500, 300);
      const leaf = stack(node(), root, outside);
      expect(ownsSideways(leaf, root)).toBe(false);
    } finally {
      delete (globalThis as unknown as { getComputedStyle?: unknown }).getComputedStyle;
    }
  });

  test("a target that is not an element is nobody's", () => {
    expect(ownsSideways(null, node())).toBe(false);
    expect(ownsSideways({}, node())).toBe(false);
  });
});
