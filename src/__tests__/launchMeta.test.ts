/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

describe("launch metadata", () => {
  test("layout sets a base url, Open Graph and a large Twitter card", () => {
    const src = readSource("app/layout.tsx");
    expect(src).toContain("metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL");
    expect(src).toContain("openGraph:");
    expect(src).toContain('card: "summary_large_image"');
  });
  test("robots allows the public pages, hides the API and points to the sitemap", () => {
    const src = readSource("app/robots.ts");
    expect(src).toContain('allow: ["/", "/privacy", "/terms"]');
    expect(src).toContain('disallow: ["/api/", "/settings"]');
    expect(src).toContain("/sitemap.xml");
  });
  test("sitemap lists the public pages", () => {
    const src = readSource("app/sitemap.ts");
    for (const p of ['"/"', '"/privacy"', '"/terms"']) expect(src).toContain(p);
  });
  test("the share image is 1200x630", () => {
    const src = readSource("app/opengraph-image.tsx");
    expect(src).toContain("width: 1200");
    expect(src).toContain("height: 630");
    expect(src).toContain("ExpenStream · Spend by the day");
  });
});
