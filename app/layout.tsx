import type { Metadata, Viewport } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import Pwa from "./components/Pwa";

export const metadata: Metadata = {
  title: "TripSplit — plan the route, split the money",
  description:
    "Multi-stop trip planner with late joiners, partial splits, live balances and a minimised settlement plan.",
  manifest: "/manifest.webmanifest",
  applicationName: "TripSplit",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "TripSplit" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1110" },
  ],
};

/** Runs before first paint so a dark-theme visitor never sees a white flash. */
const themeScript = `(function(){try{var s=localStorage.getItem("tripsplit-theme");document.documentElement.dataset.theme=(s==="dark"||s==="light")?s:"light";}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preload" href="/fonts/manrope.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/fraunces.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <div className="aurora" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        {children}
        <Pwa />
      </body>
    </html>
  );
}
