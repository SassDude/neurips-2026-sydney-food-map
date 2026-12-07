import type { Metadata } from "next";
import { CITY_CONFIGS, parseCitySlug, type CitySlug } from "@/lib/cities";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import {
  resolveCatalogArea,
  resolveCatalogCreator,
  resolveCatalogCuisine,
  resolveCatalogVenue
} from "@/lib/catalog-filters";
import { resolvePublicMeetupById } from "@/lib/agent-live";
import { resolvePublicListForShare } from "@/lib/public-list-resolver";
import { buildMeetupInviteUrl } from "@/lib/x-post-intent";

export type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

export function pickSearchParam(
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

export async function buildCityPageMetadata(
  resolved: Record<string, string | string[] | undefined>,
  forcedCity?: CitySlug
): Promise<Metadata> {
  const requestedCity = parseCitySlug(pickSearchParam(resolved, "city"));
  const matchedList = await resolvePublicListForShare(
    pickSearchParam(resolved, "list")
  );
  const city = forcedCity ?? matchedList?.city ?? requestedCity;
  const cfg = CITY_CONFIGS[city];
  const { byCity } = loadMultiCityAtlasData();
  const { venues } = byCity[city];
  const matchedVenue = resolveCatalogVenue(venues, pickSearchParam(resolved, "venue"));
  const matchedCuisine = resolveCatalogCuisine(
    venues,
    pickSearchParam(resolved, "cuisine")
  );
  const matchedArea = resolveCatalogArea(venues, pickSearchParam(resolved, "area"));
  const matchedCreator = resolveCatalogCreator(
    venues,
    pickSearchParam(resolved, "creator")
  );
  const tableParam = pickSearchParam(resolved, "table")?.trim() || "";
  const matchedMeetup = tableParam
    ? await resolvePublicMeetupById(tableParam)
    : null;
  const effectiveVenue =
    matchedVenue ||
    (matchedMeetup?.venueId
      ? resolveCatalogVenue(venues, matchedMeetup.venueId)
      : undefined);

  const latRaw = pickSearchParam(resolved, "lat");
  const lngRaw = pickSearchParam(resolved, "lng");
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
  if (city !== "sydney") qs.set("city", city);
  if (matchedList) {
    qs.set("list", matchedList.id);
  } else if (matchedMeetup) {
    qs.set("table", matchedMeetup.id);
    if (effectiveVenue) qs.set("venue", effectiveVenue.id);
  } else {
    if (matchedCuisine) qs.set("cuisine", matchedCuisine.label);
    if (matchedArea) qs.set("area", matchedArea);
    if (matchedVenue) qs.set("venue", matchedVenue.id);
    if (matchedCreator) qs.set("creator", matchedCreator);
    if (hasGps) {
      qs.set("lat", latNum.toFixed(4));
      qs.set("lng", lngNum.toFixed(4));
    }
  }

  const ogUrl = qs.toString() ? `/api/og?${qs.toString()}` : "/og-preview.png";

  let title =
    forcedCity === "melbourne"
      ? "Melbourne Live Food Atlas"
      : `wheresgood.food | ${cfg.name} · Open Right Now`;
  let ogTitle = `wheresgood.food | ${cfg.name} · Open Right Now`;
  let description =
    forcedCity === "melbourne"
      ? "Find where's actually good in Melbourne right now: laneway coffee, viral bakeries, wine bars, RestaurantBench scores, live Melbourne hours, and First Table & EatClub deals."
      : `Live ${cfg.name} open-now radar: ${venues.length} verified restaurants, cafes & bars ranked by RestaurantBench with 50% First Table & EatClub deals.`;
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
    ogTitle = title;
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
  } else if (matchedMeetup) {
    const seatsLeft = Math.max(
      0,
      matchedMeetup.seatsTotal - matchedMeetup.rsvpCount
    );
    title = matchedMeetup.isOfficialSideEvent
      ? `${matchedMeetup.title} | wheresgood.food`
      : seatsLeft > 0
        ? `${matchedMeetup.title} · ${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} left | wheresgood.food`
        : `${matchedMeetup.title} · Join Table | wheresgood.food`;
    ogTitle = title;
    description = `${matchedMeetup.dateGroup} at ${matchedMeetup.timeLabel} · ${matchedMeetup.venueName} (${matchedMeetup.neighborhood}) · Hosted by ${matchedMeetup.hostName}. RSVP on wheresgood.food.`;
    canonicalShareUrl = buildMeetupInviteUrl({
      meetupId: matchedMeetup.id,
      venueId: effectiveVenue?.id,
      city
    });
  } else if (tableParam && matchedVenue) {
    title = `Join a Group Table at ${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    ogTitle = title;
    description = `RSVP on wheresgood.food for live seats, calendar export, walking route & deal details at ${matchedVenue.name}.`;
  } else if (matchedVenue) {
    title = `${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    ogTitle = title;
    description = `${matchedVenue.cuisine} in ${matchedVenue.neighborhood} · live hours, reviews, map & bookings on wheresgood.food.`;
  } else if (matchedCuisine?.isBarFilter) {
    title = `wheresgood.bar | ${cfg.name} Bars & Wine Dens Open Right Now`;
    ogTitle = title;
    description = `Live radar of ${cfg.name}'s best cocktail dens, basement whisky bars, and natural wine rooms open right now.`;
  } else if (matchedArea) {
    title = `Open Near ${matchedArea} Right Now | wheresgood.food`;
    ogTitle = title;
    description = `Live ${cfg.name} spots open right now near ${matchedArea}, ranked by distance and RestaurantBench score.`;
  } else if (hasGps) {
    title = `Open Near You in ${cfg.name} Right Now | wheresgood.food`;
    ogTitle = title;
    description = `Live GPS radar showing the highest-rated ${cfg.name} spots open right around this pin.`;
  } else if (matchedCreator) {
    const cleanCreator = matchedCreator.replace(/^@+/, "");
    title = `${matchedCreator}'s ${cfg.name} Picks | wheresgood.food`;
    ogTitle = title;
    description = `Explore ${matchedCreator}'s verified ${cfg.name} restaurant recommendations on wheresgood.food.`;
    canonicalShareUrl =
      forcedCity === "melbourne"
        ? `https://wheresgood.food/melbourne?creator=${encodeURIComponent(cleanCreator)}&tab=map`
        : city === "melbourne"
          ? `https://wheresgood.food/?city=melbourne&creator=${encodeURIComponent(cleanCreator)}&tab=map`
          : `https://wheresgood.food/?creator=${encodeURIComponent(cleanCreator)}&tab=map`;
  }

  return {
    title,
    description,
    openGraph: {
      type: "website",
      url: canonicalShareUrl,
      siteName: "wheresgood.food",
      title: ogTitle,
      description,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: ogTitle
        }
      ]
    },
    twitter: {
      card: "summary_large_image",
      site: "@wheresgoodfood",
      creator: "@wheresgoodfood",
      title: ogTitle,
      description,
      images: [ogUrl]
    }
  };
}
