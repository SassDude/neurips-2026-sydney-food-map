import type { MetadataRoute } from "next";
import { loadMultiCityAtlasData } from "@/lib/venues-data";

const SITE_ORIGIN = "https://wheresgood.food";

export default function sitemap(): MetadataRoute.Sitemap {
  const { byCity } = loadMultiCityAtlasData();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    {
      url: SITE_ORIGIN,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1
    },
    {
      url: `${SITE_ORIGIN}/melbourne`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9
    },
    {
      url: `${SITE_ORIGIN}/?tab=meetups`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 0.85
    },
    {
      url: `${SITE_ORIGIN}/?tab=deals`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/privacy`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3
    },
    {
      url: `${SITE_ORIGIN}/terms`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3
    }
  ];

  // Top cuisines for Sydney & Melbourne
  for (const city of ["sydney", "melbourne"] as const) {
    const basePath = city === "melbourne" ? `${SITE_ORIGIN}/melbourne` : SITE_ORIGIN;
    const dining = byCity[city].venues.filter(
      (v) =>
        v.tier !== "hq" &&
        v.tier !== "precinct" &&
        v.business_status !== "CLOSED_PERMANENTLY"
    );
    const cuisines = Array.from(
      new Set(dining.map((v) => v.cuisine).filter(Boolean))
    ).sort();
    for (const cuisine of cuisines) {
      entries.push({
        url: `${basePath}/?cuisine=${encodeURIComponent(cuisine)}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.7
      });
    }
    // Top 40 cited venues per city for direct search indexing
    for (const v of dining.slice(0, 40)) {
      entries.push({
        url: `${basePath}/?venue=${encodeURIComponent(v.id)}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.6
      });
    }
  }

  return entries;
}
