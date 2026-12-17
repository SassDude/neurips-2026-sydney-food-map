import path from "node:path";
import { execFileSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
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
        : "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://va.vercel-scripts.com",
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

export default function config(phase: string): NextConfig {
  let candidate = nextConfig;
  if (phase === PHASE_PRODUCTION_BUILD && process.env.PILOT_MANIFEST_SHA256) {
    const verified = execFileSync(process.execPath, ["scripts/release-manifest.mjs"], {
      cwd: __dirname, encoding: "utf8", windowsHide: true
    }).trim().split(" ").at(-1);
    if (!verified || !/^[a-f0-9]{64}$/.test(verified) || verified !== process.env.PILOT_MANIFEST_SHA256) {
      throw new Error("Pilot build differs from the approved release.");
    }
    candidate = { ...nextConfig, env: { ...nextConfig.env, PILOT_MANIFEST_SHA256: verified } };
  }
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_BUILD) {
    const target = path.join(__dirname, "public", "ocr");
    mkdirSync(target, { recursive: true });
    const assets = [
      "tesseract.js/dist/worker.min.js",
      "tesseract.js/dist/worker.min.js.LICENSE.txt",
      "tesseract.js-core/tesseract-core-lstm.wasm.js",
      "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"
    ];
    const allowed = new Set(assets.map(asset => path.basename(asset)));
    if (!lstatSync(target).isDirectory() || readdirSync(target, { withFileTypes: true })
        .some(entry => !entry.isFile() || !allowed.has(entry.name))) {
      throw new Error("Unexpected file in public/ocr. Review generated assets before building.");
    }
    const digest = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
    for (const asset of assets) {
      const source = path.join(__dirname, "node_modules", asset);
      const destination = path.join(target, path.basename(asset));
      copyFileSync(source, destination);
      if (digest(source) !== digest(destination)) throw new Error("OCR copy mismatch");
    }
  }
  return candidate;
}
