import type { MetadataRoute } from "next";
import { getLiveAtlasSnapshot, PUBLIC_MEETUP_ID_RE } from "@/lib/agent-live";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import { guideCatalog, venuePath } from "./guide/catalog";

export const dynamic = "force-dynamic";

const SITE_ORIGIN = "https://wheresgood.food";
const MAX_SITEMAP_TABLES = 50;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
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
      url: `${SITE_ORIGIN}/melbourne?tab=meetups`,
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
      url: `${SITE_ORIGIN}/sheets`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.85
    },
    {
      url: `${SITE_ORIGIN}/sheets?preset=most-cited`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/sheets?preset=coffee`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/sheets?preset=deals`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/sheets?preset=late-night`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/sheets?preset=events`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/partners`,
      changeFrequency: "monthly",
      priority: 0.8
    },
    {
      url: `${SITE_ORIGIN}/partner-brief.html`,
      changeFrequency: "monthly",
      priority: 0.6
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
    const basePath = city === "melbourne" ? `${SITE_ORIGIN}/melbourne` : `${SITE_ORIGIN}/`;
    const guides = guideCatalog(city, byCity[city].venues);
    for (const path of [...guides.dining.map(v => venuePath(city, v)), ...guides.collections.keys()]) {
      entries.push({ url: SITE_ORIGIN + path, changeFrequency: "weekly" });
    }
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
        url: `${basePath}?cuisine=${encodeURIComponent(cuisine)}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.7
      });
    }
    // Top 40 cited venues per city for direct search indexing
    for (const v of dining.slice(0, 40)) {
      entries.push({
        url: `${basePath}?venue=${encodeURIComponent(v.id)}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.6
      });
    }
  }

  // Live upcoming open community tables (bounded, validated, non-blocking)
  try {
    const snapshot = await getLiveAtlasSnapshot();
    const minStartMs = now.getTime() - 6 * 60 * 60 * 1000;
    const seenTables = new Set<string>();
    let addedTables = 0;

    for (const m of snapshot.meetups) {
      if (addedTables >= MAX_SITEMAP_TABLES) break;
      if (!m || m.isOfficialSideEvent || !PUBLIC_MEETUP_ID_RE.test(m.id)) {
        continue;
      }
      if (seenTables.has(m.id)) continue;
      if (Math.max(0, m.seatsTotal - m.rsvpCount) <= 0) continue;
      if (m.startsAtIso) {
        const parsedMs = Date.parse(m.startsAtIso);
        if (Number.isFinite(parsedMs) && parsedMs < minStartMs) {
          continue;
        }
      }
      seenTables.add(m.id);
      const cityPart = m.city === "melbourne" ? "&city=melbourne" : "";
      entries.push({
        url: `${SITE_ORIGIN}/?tab=meetups&table=${encodeURIComponent(m.id)}${cityPart}`,
        lastModified: now,
        changeFrequency: "hourly",
        priority: 0.75
      });
      addedTables += 1;
    }
  } catch {
    // Keep static sitemap entries intact if live Convex snapshot is unreachable
  }

  return entries;
}
