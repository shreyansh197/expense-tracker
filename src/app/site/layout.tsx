import "./site.css";

/**
 * The public landing page's layout.
 *
 * Deliberately bare: it imports no providers, no app shell, no client
 * components and not even the app's stylesheet. The root layout already
 * leaves the app's providers out for these requests (the proxy marks them;
 * see src/lib/landing.ts), so what reaches the browser is server-rendered
 * HTML, site.css and the fonts. The page carries its own fixed
 * palette (site.css): it looks the same whether or not the root layout's
 * theme-init script has put class "dark" on <html>.
 */
export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="es-site">{children}</div>;
}
