import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import React from "react";
import { loadAtlasDataset } from "@/domain/anatomy/loader";
import { AppShell } from "@/features/atlas/components/AppShell";
import { OfflineAtlasProvider } from "@/features/offline/useOfflineAtlas";
import { ThemeProvider } from "@/features/theme/ThemeProvider";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: {
    default: "anatoRove — Canine Veterinary Anatomy Atlas",
    template: "%s | anatoRove",
  },
  description:
    "Interactive 2D and 3D canine veterinary anatomy atlas and offline identification study application.",
  applicationName: "anatoRove",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "anatoRove",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icons/icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/icons/icon-144.png", sizes: "144x144", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico" }],
    apple: [
      { url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#EAF9E7" },
    { media: "(prefers-color-scheme: dark)", color: "#081218" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('anatorove-theme');if(p!=='light'&&p!=='dark'&&p!=='system'){p='system';}var sys=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var t=p==='system'?sys:p;document.documentElement.dataset.theme=t;document.documentElement.dataset.themePreference=p;document.documentElement.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialDataset = loadAtlasDataset();

  return (
    <html lang="en" className={poppins.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <OfflineAtlasProvider initialDataset={initialDataset}>
            <AppShell>{children}</AppShell>
          </OfflineAtlasProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
