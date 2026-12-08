/**
 * Colours a new category can be given.
 *
 * Deep enough to carry white text (≥ 4.6:1), because the Add form fills the
 * screen with the category's colour. Chosen to sit in the gaps between the
 * built-in nine (components/home/palette.ts) — every one is at least ΔE₀₀ 12
 * from every other category colour — and well away from the "over" red
 * (ΔE₀₀ ≥ 28), which no category is allowed to look like.
 */
export const CATEGORY_SWATCHES = [
  { hex: "#468313", name: "Leaf" },
  { hex: "#475600", name: "Moss" },
  { hex: "#664D00", name: "Bronze" },
  { hex: "#6B3F77", name: "Plum" },
  { hex: "#92649E", name: "Mauve" },
  { hex: "#6D6CBB", name: "Periwinkle" },
] as const;

/** The first swatch nobody is using yet, so a new category starts distinct. */
export function nextSwatch(used: readonly string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()));
  return (CATEGORY_SWATCHES.find((c) => !taken.has(c.hex.toLowerCase())) ?? CATEGORY_SWATCHES[0]).hex;
}

/** A stable id for a new category: its name, plus a suffix so two "Pets" never collide. */
export function categoryId(name: string, rand: () => number = Math.random): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "category";
  return `${slug}-${rand().toString(36).slice(2, 6)}`;
}
