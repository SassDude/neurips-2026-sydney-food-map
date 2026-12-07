import React from "react";
import type { Metadata } from "next";
import { parseCitySlug, type CitySlug } from "@/lib/cities";
import { loadMultiCityAtlasData, type CityAtlasBundle } from "@/lib/venues-data";
import {
  buildViralSheet,
  sanitizeSheetQueryParams
} from "@/lib/viral-sheets";
import { ViralSheetsStudio } from "@/components/ViralSheetsStudio";

export const dynamic = "force-dynamic";

type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

function pickParam(
  params: Record<string, string | string[] | undefined>,
  key: string
): string | undefined {
  const raw = params[key];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : undefined;
}

function buildOgQuery(
  city: CitySlug,
  resolved: Record<string, string | string[] | undefined>
): string {
  const { preset, customFilters } = sanitizeSheetQueryParams(resolved);
  const qs = new URLSearchParams();
  qs.set("preset", preset);
  qs.set("city", city);
  qs.set("format", "og");
  if (preset === "custom") {
    if (customFilters.category) qs.set("category", customFilters.category);
    if (customFilters.neighborhood) qs.set("area", customFilters.neighborhood);
    if (customFilters.maxWalkMin) {
      qs.set("maxWalk", String(customFilters.maxWalkMin));
    }
    if (customFilters.dealsOnly) qs.set("deals", "1");
    if (customFilters.lateOnly) qs.set("late", "1");
    if (customFilters.titlePrefix) qs.set("titlePrefix", customFilters.titlePrefix);
    if (customFilters.titleAccent) qs.set("titleAccent", customFilters.titleAccent);
    if (customFilters.titleSuffix) qs.set("titleSuffix", customFilters.titleSuffix);
    if (customFilters.titleLine2) qs.set("titleLine2", customFilters.titleLine2);
    if (customFilters.venueIds && customFilters.venueIds.length > 0) {
      qs.set("ids", customFilters.venueIds.join(","));
    }
  }
  return qs.toString();
}

function toSlimSheetBundle(bundle: CityAtlasBundle): CityAtlasBundle {
  return {
    ...bundle,
    venues: bundle.venues.map((v) => ({
      ...v,
      tips: "",
      pros: [],
      watch_out: undefined,
      recent_review_summary: undefined,
      tiktok_buzz: undefined,
      thumbnail: undefined,
      photos: [],
      tiktok_videos: [],
      instagram_reels: [],
      youtube_videos: [],
      featured_reviews: [],
      busy_bars: undefined,
      integrations: undefined,
      handles: [],
      creators: []
    }))
  };
}

export async function generateMetadata({
  searchParams
}: {
  searchParams: PageSearchParams;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const city = parseCitySlug(pickParam(resolved, "city"));
  const { preset, customFilters } = sanitizeSheetQueryParams(resolved);
  const { byCity } = loadMultiCityAtlasData();
  const spec = buildViralSheet(preset, byCity[city], customFilters);

  const headline = `${spec.titlePrefix}${spec.titleAccent}${spec.titleSuffix} ${spec.titleLine2}`.trim();
  const title = `${headline} | wheresgood.food`;
  const description = `${spec.rowCount} verified picks from ${spec.threadCount} threads · ${spec.footerCta.replace("→", "").trim()} on wheresgood.food.`;
  const ogImageUrl = `/api/sheet-image?${buildOgQuery(city, resolved)}`;

  const canonicalQs = new URLSearchParams();
  if (preset !== "most-cited") canonicalQs.set("preset", preset);
  if (city !== "sydney") canonicalQs.set("city", city);
  const canonicalUrl = `https://wheresgood.food/sheets${
    canonicalQs.toString() ? `?${canonicalQs.toString()}` : ""
  }`;

  return {
    title,
    description,
    openGraph: {
      type: "website",
      url: canonicalUrl,
      siteName: "wheresgood.food",
      title,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: headline
        }
      ]
    },
    twitter: {
      card: "summary_large_image",
      site: "@wheresgoodfood",
      creator: "@wheresgoodfood",
      title,
      description,
      images: [ogImageUrl]
    }
  };
}

export default async function SheetsPage({
  searchParams
}: {
  searchParams: PageSearchParams;
}) {
  const resolved = await searchParams;
  const city = parseCitySlug(pickParam(resolved, "city"));
  const { preset, customFilters } = sanitizeSheetQueryParams(resolved);
  const { byCity } = loadMultiCityAtlasData();

  const slimBundles: Record<CitySlug, CityAtlasBundle> = {
    sydney: toSlimSheetBundle(byCity.sydney),
    melbourne: toSlimSheetBundle(byCity.melbourne)
  };

  return (
    <ViralSheetsStudio
      bundles={slimBundles}
      initialCity={city}
      initialPreset={preset}
      initialCustomFilters={customFilters}
    />
  );
}
