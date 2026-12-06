import React from "react";
import type { Metadata } from "next";
import { CITY_CONFIGS, parseCitySlug } from "@/lib/cities";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import {
  resolveCatalogArea,
  resolveCatalogCreator,
  resolveCatalogCuisine,
  resolveCatalogVenue
} from "@/lib/catalog-filters";
import { resolvePublicListForShare } from "@/lib/public-list-resolver";
import { SydneyTableShell } from "@/components/ConvexBridge";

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

function pickTopConsensusKey(
  spotVotes: Record<string, { score: number; mustGo: number }> | undefined
): string | null {
  if (!spotVotes) return null;
  let bestKey: string | null = null;
  let bestScore = 0;
  let bestMustGo = -1;
  for (const [key, summary] of Object.entries(spotVotes)) {
    if (!summary || summary.score <= 0) continue;
    if (
      summary.score > bestScore ||
      (summary.score === bestScore && summary.mustGo > bestMustGo)
    ) {
      bestKey = key;
      bestScore = summary.score;
      bestMustGo = summary.mustGo;
    }
  }
  return bestKey;
}

export async function generateMetadata({
  searchParams
}: {
  searchParams: PageSearchParams;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const requestedCity = parseCitySlug(pickParam(resolved, "city"));
  const matchedList = await resolvePublicListForShare(
    pickParam(resolved, "list")
  );
  const city = matchedList?.city ?? requestedCity;
  const cfg = CITY_CONFIGS[city];
  const { byCity } = loadMultiCityAtlasData();
  const { venues } = byCity[city];
  const matchedVenue = resolveCatalogVenue(venues, pickParam(resolved, "venue"));
  const matchedCuisine = resolveCatalogCuisine(
    venues,
    pickParam(resolved, "cuisine")
  );
  const matchedArea = resolveCatalogArea(venues, pickParam(resolved, "area"));
  const matchedCreator = resolveCatalogCreator(
    venues,
    pickParam(resolved, "creator")
  );
  const tableParam = pickParam(resolved, "table")?.trim() || "";
  const latRaw = pickParam(resolved, "lat");
  const lngRaw = pickParam(resolved, "lng");
  const latNum = latRaw ? Number(latRaw) : NaN;
  const lngNum = lngRaw ? Number(lngRaw) : NaN;
  const hasGps =
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= cfg.bounds.minLat - 0.1 &&
    latNum <= cfg.bounds.maxLat + 0.1 &&
    lngNum >= cfg.bounds.minLng - 0.1 &&
    lngNum <= cfg.bounds.maxLng + 0.1;

  const qs = new URLSearchParams();
  if (matchedList) qs.set("list", matchedList.id);
  if (city !== "sydney") qs.set("city", city);
  if (matchedCuisine) qs.set("cuisine", matchedCuisine.label);
  if (matchedArea) qs.set("area", matchedArea);
  if (matchedVenue) qs.set("venue", matchedVenue.id);
  if (matchedCreator) qs.set("creator", matchedCreator);
  if (hasGps) {
    qs.set("lat", latNum.toFixed(4));
    qs.set("lng", lngNum.toFixed(4));
  }

  const ogUrl = qs.toString() ? `/api/og?${qs.toString()}` : "/og-preview.png";

  let title = `wheresgood.food | ${cfg.name} · Open Right Now`;
  let description = `Live ${cfg.name} open-now radar: ${venues.length} verified restaurants, cafes & bars ranked by RestaurantBench with 50% First Table & EatClub deals.`;
  let canonicalShareUrl =
    city === "melbourne"
      ? "https://wheresgood.food/melbourne"
      : "https://wheresgood.food";

  if (matchedList) {
    const totalSpots =
      matchedList.venueIds.length + matchedList.customPlaces.length;
    const topConsensusKey = pickTopConsensusKey(matchedList.spotVotes);
    const topSpotName = topConsensusKey
      ? venues.find((v) => v.id === topConsensusKey)?.name ||
        matchedList.customPlaces.find((c) => c.id === topConsensusKey)?.name
      : undefined;
    const collabEditorsCount = (matchedList.collaborators?.length ?? 0) + 1;
    const collabLead = matchedList.collaborative
      ? `${collabEditorsCount} editors · `
      : "";
    title = matchedList.collaborative
      ? `${matchedList.title} (Group List · ${totalSpots} spots) | wheresgood.food`
      : `${matchedList.title} (${totalSpots} spots) | wheresgood.food`;
    description = `${collabLead}Curated by ${matchedList.authorHandle} · ${totalSpots} ${cfg.name} spots${
      topSpotName ? ` · ★ Top Pick: ${topSpotName}` : ""
    }${
      matchedList.attachedVideos.length > 0
        ? ` · ${matchedList.attachedVideos.length} video reels`
        : ""
    } · watch clips & export to Google Maps on wheresgood.food.`;
    canonicalShareUrl =
      city === "melbourne"
        ? `https://wheresgood.food/melbourne?list=${encodeURIComponent(matchedList.id)}`
        : `https://wheresgood.food/?list=${encodeURIComponent(matchedList.id)}`;
  } else if (tableParam && matchedVenue) {
    title = `Join a Group Table at ${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    description = `RSVP on wheresgood.food for live seats, calendar export, walking route & deal details at ${matchedVenue.name}.`;
  } else if (matchedVenue) {
    title = `${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    description = `${matchedVenue.cuisine} in ${matchedVenue.neighborhood} · live hours, reviews, map & bookings on wheresgood.food.`;
  } else if (matchedCuisine?.isBarFilter) {
    title = `wheresgood.bar | ${cfg.name} Bars & Wine Dens Open Right Now`;
    description = `Live radar of ${cfg.name}'s best cocktail dens, basement whisky bars, and natural wine rooms open right now.`;
  } else if (matchedArea) {
    title = `Open Near ${matchedArea} Right Now | wheresgood.food`;
    description = `Live ${cfg.name} spots open right now near ${matchedArea}, ranked by distance and RestaurantBench score.`;
  } else if (hasGps) {
    title = `Open Near You in ${cfg.name} Right Now | wheresgood.food`;
    description = `Live GPS radar showing the highest-rated ${cfg.name} spots open right around this pin.`;
  } else if (matchedCreator) {
    title = `${matchedCreator}'s ${cfg.name} Picks | wheresgood.food`;
    description = `Explore ${matchedCreator}'s verified ${cfg.name} restaurant recommendations on wheresgood.food.`;
  }

  return {
    title,
    description,
    openGraph: {
      type: "website",
      url: canonicalShareUrl,
      siteName: "wheresgood.food",
      title,
      description,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: title
        }
      ]
    },
    twitter: {
      card: "summary_large_image",
      site: "@wheresgoodfood",
      creator: "@wheresgoodfood",
      title,
      description,
      images: [ogUrl]
    }
  };
}

export default async function HomePage({
  searchParams
}: {
  searchParams: PageSearchParams;
}) {
  const resolved = await searchParams;
  const initialCity = parseCitySlug(pickParam(resolved, "city"));

  return <SydneyTableShell initialCity={initialCity} />;
}
