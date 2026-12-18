/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

// =========== Touch targets: 44px minimum ===========

describe("touch targets — all interactive elements meet 44px minimum", () => {

  describe("SpendingHeatmap (deleted — dead code cleanup)", () => {
    test("file no longer exists", () => {
      const fullPath = path.resolve(__dirname, "..", "components/dashboard/SpendingHeatmap.tsx");
      expect(fs.existsSync(fullPath)).toBe(false);
    });
  });
});
