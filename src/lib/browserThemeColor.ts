/** The paper, in each theme — what the status bar, Android chrome and launch images use. */
export const PAPER = { light: "#eeeae1", dark: "#14130f" } as const;

/**
 * Match the browser and PWA chrome to the paper of the chosen theme.
 * Every theme-color tag is set (the layout ships one per colour scheme),
 * so an in-app choice that differs from the phone's setting still wins.
 */
export function updateBrowserThemeColor() {
  const color = document.documentElement.classList.contains("dark") ? PAPER.dark : PAPER.light;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.content = color;
  });
}
