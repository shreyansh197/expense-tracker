import { TINTS } from "@/components/home/palette";
import { CATEGORY_SWATCHES } from "@/lib/categorySwatches";
import * as fs from "fs";
import * as path from "path";

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const onWhite = (hex: string) => 1.05 / (lum(hex) + 0.05);

const css = fs.readFileSync(path.join(__dirname, "../components/paper/paper.css"), "utf8");
const over = /--over:\s*(#[0-9a-f]{6})/i.exec(css)![1].toLowerCase();

describe("category colours", () => {
  const tints = Object.entries(TINTS);
  const swatches = CATEGORY_SWATCHES.map((s) => [s.name, s.hex] as const);

  test("no category wears the 'over' red", () => {
    for (const [, hex] of [...tints, ...swatches]) expect(hex.toLowerCase()).not.toBe(over);
  });

  test("white text reads on every category colour (the Add form fills with it)", () => {
    for (const [name, hex] of [...tints, ...swatches]) {
      expect([name, onWhite(hex) >= 4.5]).toEqual([name, true]);
    }
  });

  test("a new category's swatch is never one a built-in already uses", () => {
    const builtIn = new Set(tints.map(([, h]) => h.toLowerCase()));
    for (const [name, hex] of swatches) expect([name, builtIn.has(hex.toLowerCase())]).toEqual([name, false]);
  });
});
