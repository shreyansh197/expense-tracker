/// <reference types="jest" />
import {
  DEFAULT_CATEGORIES_META,
  DEFAULT_CATEGORIES,
  getAllCategories,
  categoryLabel,
  fallbackCategory,
  MAX_CATEGORY_NAME,
} from "../lib/categories";
import { wishCategory } from "../lib/wishlist";
import type { CategoryMeta } from "../types";

// =========== DEFAULT_CATEGORIES_META ===========

describe("DEFAULT_CATEGORIES_META", () => {
  test("contains 9 default categories", () => {
    expect(DEFAULT_CATEGORIES_META).toHaveLength(9);
  });

  test("each category has required fields", () => {
    for (const cat of DEFAULT_CATEGORIES_META) {
      expect(cat.id).toBeTruthy();
      expect(cat.label).toBeTruthy();
      expect(cat.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(cat.bgColor).toBeTruthy();
      expect(cat.icon).toBeTruthy();
    }
  });

  test("all IDs are unique", () => {
    const ids = DEFAULT_CATEGORIES_META.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("all labels are unique", () => {
    const labels = DEFAULT_CATEGORIES_META.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  test("expected categories are present", () => {
    const ids = DEFAULT_CATEGORIES_META.map((c) => c.id);
    expect(ids).toContain("subscriptions");
    expect(ids).toContain("transport");
    expect(ids).toContain("groceries");
    expect(ids).toContain("eat-out");
    expect(ids).toContain("shopping");
    expect(ids).toContain("miscellaneous");
    expect(ids).toContain("credit-card");
    expect(ids).toContain("internet");
    expect(ids).toContain("sip-nps");
  });

  test("bgColor is derived from color with alpha", () => {
    for (const cat of DEFAULT_CATEGORIES_META) {
      // bgColor should start with the same hex as color
      expect(cat.bgColor.startsWith(cat.color)).toBe(true);
    }
  });
});

// =========== DEFAULT_CATEGORIES ===========

describe("DEFAULT_CATEGORIES", () => {
  test("is array of category ids", () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(DEFAULT_CATEGORIES_META.length);
    for (const id of DEFAULT_CATEGORIES) {
      expect(typeof id).toBe("string");
    }
  });

  test("matches ids from DEFAULT_CATEGORIES_META", () => {
    expect(DEFAULT_CATEGORIES).toEqual(DEFAULT_CATEGORIES_META.map((c) => c.id));
  });
});

// =========== getAllCategories ===========

describe("getAllCategories", () => {
  test("returns defaults when no custom or hidden", () => {
    const result = getAllCategories();
    expect(result).toEqual(DEFAULT_CATEGORIES_META);
  });

  test("returns defaults when empty arrays", () => {
    const result = getAllCategories([], []);
    expect(result).toEqual(DEFAULT_CATEGORIES_META);
  });

  test("appends custom categories after defaults", () => {
    const custom: CategoryMeta[] = [
      { id: "pets", label: "Pets", color: "#FF0000", bgColor: "#FF000020", icon: "Dog" },
    ];
    const result = getAllCategories(custom);
    expect(result).toHaveLength(DEFAULT_CATEGORIES_META.length + 1);
    expect(result[result.length - 1].id).toBe("pets");
  });

  test("hides specified default categories", () => {
    const result = getAllCategories([], ["subscriptions", "sip-nps"]);
    expect(result).toHaveLength(DEFAULT_CATEGORIES_META.length - 2);
    expect(result.find((c) => c.id === "subscriptions")).toBeUndefined();
    expect(result.find((c) => c.id === "sip-nps")).toBeUndefined();
  });

  test("hides defaults and adds custom simultaneously", () => {
    const custom: CategoryMeta[] = [
      { id: "hobby", label: "Hobby", color: "#00FF00", bgColor: "#00FF0020", icon: "Star" },
    ];
    const result = getAllCategories(custom, ["miscellaneous"]);
    expect(result.find((c) => c.id === "miscellaneous")).toBeUndefined();
    expect(result.find((c) => c.id === "hobby")).toBeDefined();
    expect(result).toHaveLength(DEFAULT_CATEGORIES_META.length - 1 + 1);
  });

  test("hiding all defaults returns only custom", () => {
    const allDefaultIds = DEFAULT_CATEGORIES_META.map((c) => c.id);
    const custom: CategoryMeta[] = [
      { id: "only-one", label: "Only One", color: "#AABBCC", bgColor: "#AABBCC20", icon: "X" },
    ];
    const result = getAllCategories(custom, allDefaultIds);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("only-one");
  });

  test("hiding non-existent category does nothing", () => {
    const result = getAllCategories([], ["does-not-exist"]);
    expect(result).toEqual(DEFAULT_CATEGORIES_META);
  });

  test("multiple custom categories preserve order", () => {
    const customs: CategoryMeta[] = [
      { id: "a", label: "A", color: "#000001", bgColor: "#00000120", icon: "A" },
      { id: "b", label: "B", color: "#000002", bgColor: "#00000220", icon: "B" },
      { id: "c", label: "C", color: "#000003", bgColor: "#00000320", icon: "C" },
    ];
    const result = getAllCategories(customs);
    const customPart = result.slice(DEFAULT_CATEGORIES_META.length);
    expect(customPart.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
});

// =========== categoryLabel / fallbackCategory ===========

describe("categoryLabel", () => {
  const pets: CategoryMeta = { id: "pets-1", label: "Pets", color: "#111111", bgColor: "#11111120", icon: "Tag" };
  test("a custom label wins", () => expect(categoryLabel("pets-1", [pets])).toBe("Pets"));
  test("a built-in is named even when hidden", () => expect(categoryLabel("sip-nps")).toBe("SIP & NPS"));
  test("an unknown id falls back to the id", () => expect(categoryLabel("gone-9")).toBe("gone-9"));
});

describe("fallbackCategory", () => {
  test("Miscellaneous when visible", () => expect(fallbackCategory(["groceries", "miscellaneous"])).toBe("miscellaneous"));
  test("else the first visible", () => expect(fallbackCategory(["groceries", "transport"])).toBe("groceries"));
  test("nothing visible: Miscellaneous", () => expect(fallbackCategory([])).toBe("miscellaneous"));
  test("name limit is 32", () => expect(MAX_CATEGORY_NAME).toBe(32));
});

describe("wishCategory with Shopping hidden", () => {
  test("keeps shopping when visible, else the first visible", () => {
    const item = { id: "w", name: "x", price: 1 } as never;
    expect(wishCategory(item, ["shopping", "groceries"])).toBe("shopping");
    expect(wishCategory(item, ["groceries", "transport"])).toBe("groceries");
  });
});

describe("newCustomCategory and CATEGORY_SUGGESTIONS", () => {
  const { newCustomCategory, CATEGORY_SUGGESTIONS } = jest.requireActual("../lib/categories") as typeof import("../lib/categories");
  test("suggestions", () => {
    expect([...CATEGORY_SUGGESTIONS]).toEqual(["Food", "Travel", "Bills", "Shopping", "Health", "Fun"]);
  });
  test("id shape, distinct swatches, never a built-in id", () => {
    const made: CategoryMeta[] = [];
    for (const n of CATEGORY_SUGGESTIONS) made.push(newCustomCategory(n, made));
    for (const c of made) {
      expect(c.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{4}$/);
      expect(DEFAULT_CATEGORIES).not.toContain(c.id);
      expect(c.icon).toBe("Tag");
      expect(c.bgColor).toBe(`${c.color}20`);
    }
    expect(new Set(made.map((c) => c.color)).size).toBe(made.length);
    expect(newCustomCategory("Shopping", [], () => 0.123456).id).not.toBe("shopping");
  });
});
