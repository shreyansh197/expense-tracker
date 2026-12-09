import { PAPER, updateBrowserThemeColor } from "@/lib/browserThemeColor";

describe("browser theme color", () => {
  const originalDocument = global.document;
  afterEach(() => {
    global.document = originalDocument;
  });

  test("every theme-color tag takes the paper of the chosen theme", () => {
    const metas = [{ content: "" }, { content: "" }];
    let dark = false;
    global.document = {
      documentElement: { classList: { contains: (c: string) => c === "dark" && dark } },
      querySelectorAll: () => metas,
    } as unknown as Document;

    updateBrowserThemeColor();
    expect(metas.map((m) => m.content)).toEqual([PAPER.light, PAPER.light]);
    dark = true;
    updateBrowserThemeColor();
    expect(metas.map((m) => m.content)).toEqual([PAPER.dark, PAPER.dark]);
  });

  test("the paper matches the app's tokens and the launch images", () => {
    expect(PAPER).toEqual({ light: "#eeeae1", dark: "#14130f" });
  });
});
