import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    scope: "/",
    name: "wheresgood.food | Sydney & Melbourne Live Food Atlas",
    short_name: "wheresgood",
    description:
      "Verified Sydney & Melbourne restaurants, cafes & bars: RestaurantBench scores, live opening hours, TikTok & YouTube video reviews, Tried passport, lists, and First Table & EatClub deals.",
    start_url: "/",
    display: "standalone",
    background_color: "#EFF3F0",
    theme_color: "#EFF3F0",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable"
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ],
    share_target: {
      action: "/share",
      method: "GET",
      params: {
        title: "share_title",
        text: "share_text",
        url: "share_url"
      }
    }
  };
}
