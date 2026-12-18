import type { Metadata, Viewport } from "next";
import { Archivo, Caveat, Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { headers } from "next/headers";
import "./globals.css";
import { Providers } from "./providers";
import launchImages from "../../public/splash/launch.json";
import { ServiceWorkerRegistration } from "@/components/pwa/ServiceWorkerRegistration";
import { LANDING_SURFACE, SURFACE_HEADER } from "@/lib/landing";

/* The Home screen's three faces. Archivo carries the big numbers, Geist the
   interface, Geist Mono the small ledger labels. They are loaded here so the
   rest of the app can use them too. A fourth, Caveat, is the pencil that
   writes first run's headings — not preloaded, so it is only fetched by the
   one screen that uses it. */
const archivo = Archivo({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-archivo",
  axes: ["wdth"],
});

const geist = Geist({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-geist-mono",
});

const caveat = Caveat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-pencil",
  preload: false,
});

export const metadata: Metadata = {
  // Absolute base for the share-card image and canonical links.
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: "ExpenStream",
  description: "Spend by the day.",
  openGraph: {
    title: "ExpenStream",
    description: "Spend by the day.",
    siteName: "ExpenStream",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: "ExpenStream", description: "Spend by the day." },
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon.svg?v=56968511", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png?v=56968511", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png?v=56968511", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png?v=56968511", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [
      { url: "/icons/favicon-32.png?v=56968511", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png?v=56968511", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ExpenStream",
    // The first thing an iPhone shows when the app opens: paper and the
    // month as an empty ring of dots — LaunchSplash's first frame, at the
    // same size and place — so there is no dark screen and no jump.
    startupImage: launchImages.map((l) => ({
      url: l.url,
      media: `(device-width: ${l.cw}px) and (device-height: ${l.ch}px) and (-webkit-device-pixel-ratio: ${l.s}) and (orientation: portrait) and (prefers-color-scheme: ${l.theme})`,
    })),
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  // NOTE: Do NOT set viewportFit or interactiveWidget here.
  // - viewportFit=cover makes env(safe-area-inset-*) return real values (~34px
  //   on iPhone), which inflates the bottom nav height and changes iOS scroll
  //   boundary behaviour. The app components were designed without it.
  // - interactiveWidget=resizes-visual repositions the visual viewport during
  //   address-bar animations, causing scroll jank.
  // Keyboard awareness is handled entirely by the Visual Viewport API
  // (useVisualViewport hook) without changing the viewport model at all.
  // The paper, in both themes: the status bar and the launch match the app.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eeeae1" },
    { media: "(prefers-color-scheme: dark)", color: "#14130f" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  // The public landing page (src/app/site, see src/lib/landing.ts): the proxy
  // marks its requests, and it gets the fonts and the theme but none of the
  // app — no auth, sync, service worker, splash or install prompt.
  const landing = requestHeaders.get(SURFACE_HEADER) === LANDING_SURFACE;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-surface={landing ? LANDING_SURFACE : undefined}
      className={`${archivo.variable} ${geist.variable} ${geistMono.variable} ${caveat.variable}`}
    >
      <head>
        {/* Fonts are served from this site by next/font, so there is no
            font host to warm up; Supabase is, for the live sync channel. */}
        {!landing && process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
        )}
        {/* The theme before the first paint: without this a phone in dark
            mode painted the light page, then switched — or the other way
            round — on every launch. Same rule as ThemeProvider. */}
        <Script
          id="theme-init"
          nonce={nonce}
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}`,
          }}
        />
        {!landing && (
          <Script
            id="pwa-install-listener"
            nonce={nonce}
            strategy="beforeInteractive"
            dangerouslySetInnerHTML={{
              __html: `window.__pwaInstallPrompt=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwaInstallPrompt=e;});`,
            }}
          />
        )}
      </head>
      <body>
        {landing ? (
          children
        ) : (
          <>
            <Providers>{children}</Providers>
            <ServiceWorkerRegistration />
          </>
        )}
      </body>
    </html>
  );
}
