import { updateBrowserThemeColor } from "@/lib/browserThemeColor";

describe("browser theme color", () => {
  const originalDocument = global.document;
  const originalGetComputedStyle = global.getComputedStyle;

  afterEach(() => {
    global.document = originalDocument;
    global.getComputedStyle = originalGetComputedStyle;
  });

  test("tracks the resolved page background as it changes", () => {
    const meta = { content: "" };
    let background = "#FAF7F2";
    global.document = {
      documentElement: {},
      querySelector: () => meta,
    } as unknown as Document;
    global.getComputedStyle = jest.fn(() => ({
      getPropertyValue: () => ` ${background} `,
    })) as unknown as typeof getComputedStyle;

    updateBrowserThemeColor();
    expect(meta.content).toBe("#FAF7F2");
    background = "#141C28";
    updateBrowserThemeColor();
    expect(meta.content).toBe("#141C28");
  });
});
