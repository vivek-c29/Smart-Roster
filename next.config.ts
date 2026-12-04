import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Classic rendering model: pages read live data on every request (marked with
  // `export const dynamic = "force-dynamic"`). A roster tool must never show stale data,
  // so Next 16's Cache Components (cacheComponents) are deliberately left off.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
