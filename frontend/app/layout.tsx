import type { Metadata } from "next";
import "./globals.css";
import React from "react";
import AuthWrapper from "@/components/auth-wrapper";

export const metadata: Metadata = {
  title: "Project Pretzel",
  description: "Construction project management",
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
      </body>
    </html>
  );
}