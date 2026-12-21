import type { NextConfig } from "next";

const backendUrl = (process.env.SOLAR_BACKEND_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  // `next dev` blocks its client scripts for hosts other than localhost, which left every
  // button dead when the app was opened at http://127.0.0.1:3000 as the README suggests.
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    // Detection of a large image plus the OpenStreetMap building lookup can take minutes, and the
    // rewrite proxy otherwise drops the request after 30 seconds.
    proxyTimeout: 10 * 60 * 1000,
  },
  async rewrites() {
    return [
      { source: "/api/solar/requirements", destination: `${backendUrl}/requirements` },
      { source: "/api/solar/sample-geotiff", destination: `${backendUrl}/sample-geotiff` },
      { source: "/api/solar/detect-geotiff", destination: `${backendUrl}/detect-geotiff` },
      { source: "/api/solar/region-labels/:outputId", destination: `${backendUrl}/region-labels/:outputId` },
      { source: "/api/solar/export-geojson/:outputId", destination: `${backendUrl}/export-geojson/:outputId` },
      { source: "/api/solar/outputs/:file", destination: `${backendUrl}/outputs/:file` },
      { source: "/api/solar/analyses", destination: `${backendUrl}/analyses` },
      { source: "/api/solar/analyses/:id", destination: `${backendUrl}/analyses/:id` },
      { source: "/api/solar/analyses/:id/computed", destination: `${backendUrl}/analyses/:id/computed` },
      { source: "/api/solar/analyses/:id/osm-filter", destination: `${backendUrl}/analyses/:id/osm-filter` },
    ];
  },
};

export default nextConfig;
