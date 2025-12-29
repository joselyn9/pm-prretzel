import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Remove output: "export" and related static settings
  // Remove basePath and assetPrefix (not needed on Vercel/Netlify)

  turbopack: {
    root: path.join(__dirname),
  },

  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "googleusercontent.com" },
    ],
  },
};

export default nextConfig;