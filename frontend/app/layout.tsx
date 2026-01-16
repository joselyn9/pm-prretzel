import type { Metadata, Viewport } from "next";
import "./globals.css";
import React from "react";
import AuthWrapper from "@/components/auth-wrapper";
import InstallPrompt from "@/components/install-prompt";

export const metadata: Metadata = {
  title: "Project Pretzel",
  description: "Construction project management",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Project Pretzel",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0f766e", // Teal-700 to match your app header
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AuthWrapper>{children}</AuthWrapper>
        <InstallPrompt />
      </body>
    </html>
  );
}