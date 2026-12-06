import React from "react";
import type { Metadata } from "next";
import {
  getInitialSnapshots,
  getInitialTableMatches,
  loadAtlasData
} from "@/lib/venues-data";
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

export async function generateMetadata({
  searchParams
}: {
  searchParams: PageSearchParams;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const { venues } = loadAtlasData();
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
  const matchedList = await resolvePublicListForShare(
    pickParam(resolved, "list")
  );
  const latRaw = pickParam(resolved, "lat");
  const lngRaw = pickParam(resolved, "lng");
  const latNum = latRaw ? Number(latRaw) : NaN;
  const lngNum = lngRaw ? Number(lngRaw) : NaN;
  const hasGps =
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -34.2 &&
    latNum <= -33.5 &&
    lngNum >= 150.8 &&
    lngNum <= 151.5;

  const qs = new URLSearchParams();
  if (matchedList) qs.set("list", matchedList.id);
  if (matchedCuisine) qs.set("cuisine", matchedCuisine.label);
  if (matchedArea) qs.set("area", matchedArea);
  if (matchedVenue) qs.set("venue", matchedVenue.id);
  if (matchedCreator) qs.set("creator", matchedCreator);
  if (hasGps) {
    qs.set("lat", latNum.toFixed(4));
    qs.set("lng", lngNum.toFixed(4));
  }

  const ogUrl = qs.toString() ? `/api/og?${qs.toString()}` : "/og-preview.png";

  let title = "wheresgood.food | Sydney · Open Right Now";
  let description =
    `Live Sydney open-now radar: ${venues.length} verified restaurants, cafes & bars ranked by RestaurantBench with 50% First Table & EatClub deals.`;
  let canonicalShareUrl = "https://wheresgood.food";

  if (matchedList) {
    const totalSpots =
      matchedList.venueIds.length + matchedList.customPlaces.length;
    title = `${matchedList.title} (${totalSpots} spots) | wheresgood.food`;
    description = `Curated by ${matchedList.authorHandle} · ${totalSpots} Sydney spots${
      matchedList.attachedVideos.length > 0
        ? ` · ${matchedList.attachedVideos.length} video reels`
        : ""
    } · watch clips & export to Google Maps on wheresgood.food.`;
    canonicalShareUrl = `https://wheresgood.food/?list=${encodeURIComponent(matchedList.id)}`;
  } else if (matchedVenue) {
    title = `${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    description = `${matchedVenue.cuisine} in ${matchedVenue.neighborhood} · live hours, reviews, map & bookings on wheresgood.food.`;
  } else if (matchedCuisine?.isBarFilter) {
    title = "wheresgood.bar | Sydney Bars & Wine Dens Open Right Now";
    description =
      "Live radar of Sydney's best cocktail dens, basement whisky bars, and natural wine rooms open right now.";
  } else if (matchedArea) {
    title = `Open Near ${matchedArea} Right Now | wheresgood.food`;
    description = `Live Sydney spots open right now near ${matchedArea}, ranked by distance and RestaurantBench score.`;
  } else if (hasGps) {
    title = "Open Near You in Sydney Right Now | wheresgood.food";
    description =
      "Live GPS radar showing the highest-rated Sydney spots open right around this pin.";
  } else if (matchedCreator) {
    title = `${matchedCreator}'s Sydney Picks | wheresgood.food`;
    description = `Explore ${matchedCreator}'s verified Sydney restaurant recommendations on wheresgood.food.`;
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
      title,
      description,
      images: [ogUrl]
    }
  };
}

export default function HomePage() {
  const { venues, realEvents, lastSyncedLabel } = loadAtlasData();
  const initialSnapshots = getInitialSnapshots(venues);
  const initialMatches = getInitialTableMatches();

  return (
    <SydneyTableShell
      initialVenues={venues}
      initialMeetups={realEvents}
      initialSnapshots={initialSnapshots}
      initialMatches={initialMatches}
      lastSyncedLabel={lastSyncedLabel}
    />
  );
}
