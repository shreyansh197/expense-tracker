import { readFileSync } from "fs";
import { join } from "path";

const read = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");

describe("a phone held sideways", () => {
  test("gets the standing-dock layouts: the CSS and the hook use the same short-landscape rule", () => {
    const css = read("components/paper/paper.css");
    const hook = read("hooks/useLayoutTier.ts");
    expect(css).toContain("((min-width: 700px) and (max-height: 520px) and (orientation: landscape))");
    expect(hook).toContain("(min-width: ${TIER_MIN.tablet}px) and (max-height: 520px) and ${LANDSCAPE}");
  });
});
