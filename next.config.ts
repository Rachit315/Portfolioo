import type { NextConfig } from "next";

const cache = (value: string) => [{ key: "Cache-Control", value }];
const WEEK = "public, max-age=604800, stale-while-revalidate=2592000";
const FOREVER = "public, max-age=31536000, immutable"; // rename a file when it changes

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // The encrypted slides are read from disk, so they have to travel with the server.
  outputFileTracingIncludes: { "/api/case": ["./private/case/**"], "/api/case/*": ["./private/case/**"] },
  images: { qualities: [75, 90], minimumCacheTTL: 2678400 },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
      ],
    },
    // By default Vercel has browsers ask again for every one of these on every visit.
    { source: "/:folder(assets|videos|sounds)/:file*", headers: cache(WEEK) },
    { source: "/fonts/:file*", headers: cache(FOREVER) },
    // The loading screen has to be there before anything else.
    { source: "/loader/:file(.*\\.webp)", headers: cache(FOREVER) },
    { source: "/loader/tunnel.js", headers: cache("public, max-age=3600, stale-while-revalidate=604800") },
  ],
  // Pages of the first portfolio that people and search engines may still have.
  redirects: async () => [{ source: "/projects/:slug*", destination: "/work/designs", permanent: true }],
};

export default config;
