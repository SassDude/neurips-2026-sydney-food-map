import React from "react";
import type { Metadata } from "next";
import {
  getInitialSnapshots,
  getInitialTableMatches,
  loadAtlasData
} from "@/lib/venues-data";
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
  const cuisine = pickParam(resolved, "cuisine");
  const area = pickParam(resolved, "area");
  const venue = pickParam(resolved, "venue");
  const creator = pickParam(resolved, "creator");
  const lat = pickParam(resolved, "lat");
  const lng = pickParam(resolved, "lng");

  const qs = new URLSearchParams();
  if (cuisine) qs.set("cuisine", cuisine);
  if (area) qs.set("area", area);
  if (venue) qs.set("venue", venue);
  if (creator) qs.set("creator", creator);
  if (lat && lng) {
    qs.set("lat", lat);
    qs.set("lng", lng);
  }

  const ogUrl = qs.toString() ? `/api/og?${qs.toString()}` : "/api/og";

  let title = "wheresgood.food | Sydney · Open Right Now";
  let description =
    "Live Sydney open-now radar: 112 verified restaurants, cafes & bars ranked by RestaurantBench with 50% First Table & EatClub deals.";

  if (venue) {
    const { venues } = loadAtlasData();
    const match = venues.find((v) => v.id === venue);
    if (match) {
      title = `${match.name} (${match.neighborhood}) | wheresgood.food`;
      description = `${match.cuisine} in ${match.neighborhood} · live hours, reviews, map & bookings on wheresgood.food.`;
    }
  } else if (cuisine && cuisine.toLowerCase().includes("bar")) {
    title = "wheresgood.bar | Sydney Bars & Wine Dens Open Right Now";
    description =
      "Live radar of Sydney's best cocktail dens, basement whisky bars, and natural wine rooms open right now.";
  } else if (area) {
    title = `Open Near ${area} Right Now | wheresgood.food`;
    description = `Live Sydney spots open right now near ${area}, ranked by distance and RestaurantBench score.`;
  } else if (lat && lng) {
    title = "Open Near You in Sydney Right Now | wheresgood.food";
    description =
      "Live GPS radar showing the highest-rated Sydney spots open right around this pin.";
  } else if (creator) {
    title = `${creator}'s Sydney Picks | wheresgood.food`;
    description = `Explore ${creator}'s verified Sydney restaurant recommendations on wheresgood.food.`;
  }

  return {
    title,
    description,
    openGraph: {
      type: "website",
      url: "https://wheresgood.food",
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
