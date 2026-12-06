import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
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

export default nextConfig;
