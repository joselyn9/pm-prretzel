import type { Metadata } from "next";
import "./globals.css";
import React from "react";
import NavShell from "@/components/nav-shell";

export const metadata: Metadata = {
  title: "Construction Workspace",
  description: "Projects, estimates, and communication for construction teams.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <NavShell>{children}</NavShell>
      </body>
    </html>
  );
}
