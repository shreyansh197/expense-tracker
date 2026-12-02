/** Match browser and Android PWA chrome to the current page background. */
export function updateBrowserThemeColor() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  const color = getComputedStyle(document.documentElement).getPropertyValue("--page-bg").trim();
  if (color) meta.content = color;
}
