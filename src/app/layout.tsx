import type { Metadata, Viewport } from "next";
import React from "react";
import { loadAtlasDataset } from "@/domain/anatomy/loader";
import { AppShell } from "@/features/atlas/components/AppShell";
import { OfflineAtlasProvider } from "@/features/offline/useOfflineAtlas";
import { ThemeProvider } from "@/features/theme/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "anatoRove — Canine Veterinary Anatomy Atlas",
    template: "%s | anatoRove",
  },
  description:
    "Responsive, installable 2D canine veterinary anatomy atlas and offline identification study web app.",
  applicationName: "anatoRove",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "anatoRove",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0d746d" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1012" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('anatorove-theme');var t=(s==='dark'||s==='light')?s:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialDataset = loadAtlasDataset();

  return (
    <html lang="en" suppressHydrationWarning>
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
