import type { NextConfig } from "next";

// EXPORT=1 genera un sitio estático en /out (vista previa / hosting estático)
const isExport = process.env.EXPORT === "1";

const nextConfig: NextConfig = {
  ...(isExport ? { output: "export" as const, images: { unoptimized: true } } : {}),
  cacheComponents: !isExport,
  partialPrefetching: !isExport,
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
