import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The dev-only Next.js badge defaults to bottom-left, where it covers the editor's ☰ button on a
  // phone held sideways. Bottom-right is the panel's empty corner on every layout.
  devIndicators: { position: "bottom-right" },
  // /engine/[file] reads the Stockfish build from node_modules at runtime; serverless bundles only
  // keep files they can trace, so name them.
  outputFileTracingIncludes: { "/engine/[file]": ["./node_modules/stockfish/bin/stockfish-19-lite-single.*"] },
  experimental: {
    // Repertoire PGN imports go through a server action; 1MB (the default) is too small for big files.
    serverActions: { bodySizeLimit: "8mb" },
  },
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
