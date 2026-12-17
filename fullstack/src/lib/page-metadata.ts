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
  const catalog = byCity[city].venues;
  // Match the Sydney sitemap's public dining catalog.
  const venues = city === "sydney"
    ? catalog.filter(v => v.tier !== "hq" && v.tier !== "precinct" &&
        v.business_status !== "CLOSED_PERMANENTLY")
    : catalog;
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

  const qs = new URLSearchParams();
  if (city !== "sydney") qs.set("city", city);
  if (matchedList) {
    qs.set("list", matchedList.id);
  } else if (matchedMeetup) {
    qs.set("table", matchedMeetup.id);
    if (effectiveVenue) qs.set("venue", effectiveVenue.id);
  } else if (city === "melbourne") {
    if (matchedCuisine) qs.set("cuisine", matchedCuisine.label);
    if (matchedArea) qs.set("area", matchedArea);
    if (matchedVenue) qs.set("venue", matchedVenue.id);
    if (matchedCreator) qs.set("creator", matchedCreator);
  }

  let title =
    city === "melbourne"
      ? "Melbourne Live Food Atlas | Restaurants, cafes & bars"
      : `wheresgood.food | ${cfg.name} · Open Right Now`;
  let description =
    city === "melbourne"
      ? "Explore Melbourne restaurants, cafes and bars on a map. Search by dish or suburb, compare menu prices where available and check opening hours."
      : `Explore ${venues.length} Sydney restaurants, cafes and bars on a map. Find places by neighbourhood or cuisine and check opening hours and available menu prices.`;
  let canonicalShareUrl =
    city === "melbourne"
      ? "https://wheresgood.food/melbourne"
      : "https://wheresgood.food";

  function focusSydney(key: "venue" | "area" | "cuisine", value: string) {
    qs.set(key, value);
    canonicalShareUrl += `/?${key}=${encodeURIComponent(value)}`;
  }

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
    description = `${matchedMeetup.dateGroup} at ${matchedMeetup.timeLabel} · ${matchedMeetup.venueName} (${matchedMeetup.neighborhood}) · Hosted by ${matchedMeetup.hostName}. RSVP on wheresgood.food.`;
    canonicalShareUrl = buildMeetupInviteUrl({
      meetupId: matchedMeetup.id,
      venueId: effectiveVenue?.id,
      city
    });
  } else if (city === "melbourne" && matchedVenue) {
    title = `${matchedVenue.name} in ${matchedVenue.neighborhood}, Melbourne`;
    description = `Explore ${matchedVenue.cuisine} at ${matchedVenue.name} in Melbourne. See the location, opening hours and available menu details.`;
    canonicalShareUrl += `?venue=${encodeURIComponent(matchedVenue.id)}`;
  } else if (city === "melbourne" && matchedCuisine) {
    title = `${matchedCuisine.label} in Melbourne`;
    description = `Explore ${matchedCuisine.label} options in Melbourne on a map. Compare locations, opening hours and available menu prices.`;
    canonicalShareUrl += `?cuisine=${encodeURIComponent(matchedCuisine.label)}`;
  } else if (tableParam && matchedVenue) {
    focusSydney("venue", matchedVenue.id);
    title = `Join a Group Table at ${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    description = `RSVP on wheresgood.food for live seats, calendar export, walking route & deal details at ${matchedVenue.name}.`;
  } else if (matchedVenue) {
    focusSydney("venue", matchedVenue.id);
    title = `${matchedVenue.name} (${matchedVenue.neighborhood}) | wheresgood.food`;
    description = `Explore ${matchedVenue.cuisine} at ${matchedVenue.name} in ${matchedVenue.neighborhood}, Sydney. Check the map, opening hours and available menu details.`;
  } else if (matchedCuisine?.isBarFilter) {
    focusSydney("cuisine", matchedCuisine.label);
    title = `wheresgood.bar | ${cfg.name} Bars & Wine Dens Open Right Now`;
    description = `Live radar of ${cfg.name}'s best cocktail dens, basement whisky bars, and natural wine rooms open right now.`;
  } else if (city === "melbourne" && matchedArea) {
    title = `Where to eat in ${matchedArea}, Melbourne`;
    description = `Find places to eat in ${matchedArea} on the Melbourne food map. Browse by cuisine and check opening hours.`;
    canonicalShareUrl += `?area=${encodeURIComponent(matchedArea)}`;
  } else if (matchedArea) {
    focusSydney("area", matchedArea);
    title = `Open Near ${matchedArea} Right Now | wheresgood.food`;
    description = `Live ${cfg.name} spots open right now near ${matchedArea}, ranked by distance and RestaurantBench score.`;
  } else if (matchedCreator) {
    qs.set("creator", matchedCreator);
    const cleanCreator = matchedCreator.replace(/^@+/, "");
    title = `${matchedCreator}'s ${cfg.name} Picks | wheresgood.food`;
    description = `Explore ${matchedCreator}'s verified ${cfg.name} restaurant recommendations on wheresgood.food.`;
    canonicalShareUrl = city === "melbourne"
      ? `https://wheresgood.food/melbourne?creator=${encodeURIComponent(cleanCreator)}&tab=map`
      : `https://wheresgood.food/?creator=${encodeURIComponent(cleanCreator)}&tab=map`;
  } else if (matchedCuisine) {
    focusSydney("cuisine", matchedCuisine.label);
    description = `Find ${matchedCuisine.label} in Sydney. Compare locations, opening hours and available menu prices on the food map.`;
  }

  const publicParams = new Set([
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
    ...(matchedVenue ? ["venue"] : []),
    ...(matchedCuisine ? ["cuisine"] : []),
    ...(matchedArea ? ["area"] : []),
    ...(matchedCreator ? ["creator"] : []),
    ...(matchedList ? ["list"] : []),
    ...(matchedMeetup ? ["table"] : [])
  ]);
  const privateQuery = Object.entries(resolved).some(([key, value]) => {
    if (typeof value !== "string") return true;
    if (key === "city") return !["sydney", "melbourne", "melb"].includes(value.trim().toLowerCase());
    if (key === "tab") return !["timeline", "map", "bench", "deals", "meetups"].includes(value);
    return !publicParams.has(key);
  });
  const ogUrl = qs.size ? `/api/og?${qs.toString()}` : "/og-preview.png";
  return {
    ...(privateQuery && { robots: { index: false } }),
    alternates: { canonical: canonicalShareUrl },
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
      images: [{ url: ogUrl, alt: title }]
    }
  };
}
