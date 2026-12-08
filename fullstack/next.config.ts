import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self)"
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload"
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      isDev
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com"
        : "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://*.convex.cloud wss://*.convex.cloud https://*.convex.site https://tiles.openfreemap.org https://*.openfreemap.org https://photon.komoot.io https://vitals.vercel-insights.com https://va.vercel-scripts.com",
      "worker-src 'self' blob:",
      "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://www.tiktok.com https://www.instagram.com https://www.sevenrooms.com https://bookings.nowbookit.com https://www.opentable.com.au",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join("; ")
  }
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate"
          },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "X-Content-Type-Options", value: "nosniff" }
        ]
      },
      {
        source: "/llms.txt",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" }
        ]
      },
      {
        source: "/skill.md",
        headers: [
          { key: "Content-Type", value: "text/markdown; charset=utf-8" },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" }
        ]
      }
    ];
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.wheresgood.food" }],
        destination: "https://wheresgood.food/:path*",
        permanent: true
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "whereisgood.food" }],
        destination: "https://wheresgood.food/:path*",
        permanent: true
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.whereisgood.food" }],
        destination: "https://wheresgood.food/:path*",
        permanent: true
      },
      {
        source: "/",
        has: [{ type: "host", value: "wheresgood.bar" }],
        destination: "https://wheresgood.food/?cuisine=Pubs%20%26%20Wine%20Bars",
        permanent: false
      },
      {
        source: "/:path+",
        has: [{ type: "host", value: "wheresgood.bar" }],
        destination: "https://wheresgood.food/:path+",
        permanent: false
      },
      {
        source: "/",
        has: [{ type: "host", value: "www.wheresgood.bar" }],
        destination: "https://wheresgood.food/?cuisine=Pubs%20%26%20Wine%20Bars",
        permanent: false
      },
      {
        source: "/:path+",
        has: [{ type: "host", value: "www.wheresgood.bar" }],
        destination: "https://wheresgood.food/:path+",
        permanent: false
      }
    ];
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "unavatar.io" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "p16-sign-sg.tiktokcdn.com" },
      { protocol: "https", hostname: "places.googleapis.com" }
    ]
  }
};

export default nextConfig;
