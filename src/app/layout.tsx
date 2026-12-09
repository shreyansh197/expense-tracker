import type { Metadata, Viewport } from "next";
import { Sora, Plus_Jakarta_Sans, Archivo, Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { headers } from "next/headers";
import "./globals.css";
import { Providers } from "./providers";
import launchImages from "../../public/splash/launch.json";
import { ServiceWorkerRegistration } from "@/components/pwa/ServiceWorkerRegistration";

const sora = Sora({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sora",
  weight: ["400", "600", "700"],
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
  weight: ["300", "400", "500", "600", "700"],
});

/* The Home screen's three faces. Archivo carries the big numbers, Geist the
   interface, Geist Mono the small ledger labels. They are loaded here so the
   rest of the app can use them too; nothing else changes typeface. */
const archivo = Archivo({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-archivo",
  axes: ["wdth"],
});

const geist = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "ExpenStream",
  description: "Spend by the day.",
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
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sora.variable} ${jakarta.variable} ${archivo.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <head>
        {/* Preconnect to font and Supabase origins to cut TTFB */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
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
        <Script
          id="pwa-install-listener"
          nonce={nonce}
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `window.__pwaInstallPrompt=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwaInstallPrompt=e;});`,
          }}
        />
      </head>
      <body>
        <Providers>{children}</Providers>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
