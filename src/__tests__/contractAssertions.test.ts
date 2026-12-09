/// <reference types="jest" />
import { stripComments } from "./helpers/contractAssertions";

/**
 * The helper every source-reading contract leans on. Until Dec 2026 its
 * JSX-comment pattern could start at `{` + a doc comment (an interface or an
 * object literal) and run on to the next "*\/}" far below, deleting the code in
 * between — 4 files, up to 10k characters each, were silently checked in part.
 */
describe("stripComments", () => {
  test("a JSX comment is one comment, never a span across code", () => {
    const src = [
      "interface Props {",
      "  /** what the origin shows */",
      "  label: string;",
      "}",
      "const KEEP_ME = 420;",
      "export function C() {",
      "  return <div>{/* a note */}<span /></div>;",
      "}",
    ].join("\n");
    const out = stripComments(src);
    expect(out).toContain("const KEEP_ME = 420;");
    expect(out).toContain("label: string;");
    expect(out).not.toContain("a note");
    expect(out).not.toContain("what the origin shows");
  });

  test("still removes line and block comments, but not URLs", () => {
    const out = stripComments('const a = 1; // gone\n/* gone too */ const u = "https://x.app";');
    expect(out).not.toContain("gone");
    expect(out).toContain('"https://x.app"');
  });
});

describe("readSource", () => {
  test("reads CRLF files (Windows checkouts) as LF, so multi-line assertions hold", () => {
    const fs = jest.requireActual<typeof import("fs")>("fs");
    const spy = jest.spyOn(fs, "readFileSync").mockReturnValueOnce("There is no\r\n  undo.\r\n");
    const { readSource } = jest.requireActual<typeof import("./helpers/contractAssertions")>("./helpers/contractAssertions");
    expect(readSource("x.tsx")).toBe("There is no\n  undo.\n");
    spy.mockRestore();
  });
});
