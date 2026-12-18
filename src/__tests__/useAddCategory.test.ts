/// <reference types="jest" />
jest.mock("@/hooks/useSettings", () => ({ useSettings: () => ({ updateSettings: jest.fn() }) }));
import { addCategory } from "@/hooks/useAddCategory";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import type { CategoryMeta } from "@/types";

const own: CategoryMeta = { id: "pets-abcd", label: "Pets", color: "#123456", bgColor: "#12345620", icon: "Tag" };
const make = (seeded = true, custom: CategoryMeta[] = [], hidden: string[] = [...DEFAULT_CATEGORIES]) => {
  const write = jest.fn();
  return { write, deps: { snapshot: () => ({ customCategories: custom, hiddenDefaults: hidden }), seeded: () => seeded, write } };
};

describe("addCategory", () => {
  test("unseeded is an error with no write", () => {
    const m = make(false);
    expect(addCategory("Food", m.deps)).toHaveProperty("error");
    expect(m.write).not.toHaveBeenCalled();
  });
  test("an empty name is an error", () => {
    const m = make();
    expect(addCategory("   ", m.deps)).toEqual({ error: "Give it a name." });
  });
  test("a duplicate label (any case) is an error", () => {
    const m = make(true, [own]);
    expect(addCategory("pets", m.deps)).toHaveProperty("error");
    expect(m.write).not.toHaveBeenCalled();
  });
  test("success writes the snapshot list plus one", () => {
    const m = make(true, [own]);
    const r = addCategory("food", m.deps);
    expect(r).toHaveProperty("id");
    const written = m.write.mock.calls[0][0].customCategories as CategoryMeta[];
    expect(written).toHaveLength(2);
    expect(written[0]).toBe(own);
    expect(written[1].label).toBe("Food");
  });
});
