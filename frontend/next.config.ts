import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Remove output: "export" - we'll deploy as regular Next.js
  trailingSlash: true,

  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "googleusercontent.com" },
    ],
  },
};

export default nextConfig;