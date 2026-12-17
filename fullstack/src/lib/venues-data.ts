import rawSydneyMasterJson from "../../data/venues_master.json";
import { privateRoomFor } from "./private-dining";
import sydneyThumbsJson from "../../data/thumbnails.json";
import sydneyEnrichedJson from "../../data/enriched_media_and_events.json";
import rawMelbourneMasterJson from "../../data/melbourne_venues_master.json";
import melbourneThumbsJson from "../../data/melbourne_thumbnails.json";
import melbourneEnrichedJson from "../../data/melbourne_enriched_media.json";
import { CITY_CONFIGS, type CitySlug } from "./cities";
import type {
  BookingEmbedType,
  BookingMode,
  BusinessStatus,
  MeetupItem,
  SnapshotItem,
  TableMatchProfile,
  Venue,
  VenueEditorialRef,
  VenueFoodPhoto,
  VenueInstagramReel,
  VenueReviewSnippet,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "./types";
import {
  CITY_HUB_PLACE_QUERIES,
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildNativeInstagramUrl,
  buildTikTokPlaceUrl
} from "./referrals";
import { buildAllVenuePlatformUrls } from "./integrations";
import { isSafeEditorialUrl } from "./url-safety";

interface RawVenue {
  id: string;
  canonical_name?: string;
  name: string;
  rank?: number | null;
  tier?: string;
  citations?: number;
  recent_30d_mentions?: number;
  hot_30d?: boolean;
  business_status?: BusinessStatus;
  last_verified_label?: string;
  category?: string;
  cuisine?: string;
  neighborhood?: string;
  address?: string;
  lat: number;
  lng: number;
  dist_km?: number;
  walk_min?: number;
  transit_label?: string;
  tips?: string;
  price?: string;
  google_place_id?: string;
  google_rating?: number;
  google_reviews?: number;
  google_reviews_label?: string;
  sentiment_score?: number;
  sentiment_label?: string;
  pros?: string[];
  watch_out?: string;
  recent_review_summary?: string;
  tiktok_buzz?: string;
  tiktok_place_url?: string;
  tiktok_place_id?: string;
  instagram_handle?: string;
  sources?: string[];
  handles?: Array<{ handle: string; url: string }>;
  creators?: Array<{ handle: string; platform: "x" | "tiktok" | "instagram"; url: string }>;
  deal?: {
    platforms: Array<"eatclub" | "first_table">;
    badge: string;
    detail: string;
    url: string;
    platform_urls?: Partial<Record<"eatclub" | "first_table", string>>;
  };
  booking_url?: string;
  booking_provider?: string;
  booking_mode?: BookingMode;
  booking_embed_type?: BookingEmbedType;
  booking_embed_id?: string;
  booking_embed_url?: string;
  booking_note?: string;
  photos?: VenueFoodPhoto[];
  tiktok_videos?: VenueTikTokVideo[];
  instagram_reels?: VenueInstagramReel[];
  featured_reviews?: VenueReviewSnippet[];
  editorial_refs?: VenueEditorialRef[];
  yelp_alias?: string;
  opentable_rid?: string;
  opentable_slug?: string;
  resy_slug?: string;
  zomato_url?: string;
  tripadvisor_url?: string;
  foursquare_id?: string;
  integrations?: Venue["integrations"];
}

interface EnrichedMediaPayload {
  last_updated?: string;
  venues?: Record<
    string,
    {
      google_place_id?: string;
      tiktok_place_url?: string;
      tiktok_place_id?: string;
      instagram_handle?: string;
      business_status?: BusinessStatus;
      still_open_note?: string;
      tiktok_videos?: VenueTikTokVideo[];
      instagram_reels?: VenueInstagramReel[];
      youtube_videos?: VenueYouTubeVideo[];
      photos?: VenueFoodPhoto[];
      featured_reviews?: VenueReviewSnippet[];
      editorial_refs?: VenueEditorialRef[];
      hot_30d?: boolean;
      recent_30d_mentions?: number;
      hours_summary?: string;
      hours_schedule?: Record<string, Array<[number, number]>>;
      hours_verified?: boolean;
      busy_peak?: string;
      quiet_window?: string;
      busy_bars?: number[];
      dietary_tags?: string[];
      booking_url?: string;
      booking_provider?: string;
      booking_mode?: BookingMode;
      booking_embed_type?: BookingEmbedType;
      booking_embed_id?: string;
      booking_embed_url?: string;
      booking_note?: string;
      yelp_alias?: string;
      opentable_rid?: string;
      opentable_slug?: string;
      resy_slug?: string;
      zomato_url?: string;
      tripadvisor_url?: string;
      foursquare_id?: string;
      integrations?: Venue["integrations"];
    }
  >;
  real_neurips_events?: MeetupItem[];
  real_events?: MeetupItem[];
}

export interface CityAtlasBundle {
  city: CitySlug;
  venues: Venue[];
  lastSyncedLabel: string;
  threadCount: number;
  realEvents: MeetupItem[];
}

function hydrateCityAtlas(
  city: CitySlug,
  rawMasterUnknown: unknown,
  thumbsUnknown: unknown,
  enrichedUnknown: unknown
): CityAtlasBundle {
  const cfg = CITY_CONFIGS[city];
  const rawMaster = rawMasterUnknown as {
    last_synced_label?: string;
    thread_count?: number;
    venues: RawVenue[];
  };
  const thumbs = thumbsUnknown as Record<string, string>;
  const enriched = enrichedUnknown as EnrichedMediaPayload;
  const enrichedVenues = enriched.venues || {};

  const venues: Venue[] = (rawMaster.venues || []).map((v, idx) => {
    const extra = enrichedVenues[v.id] || {};
    const citations = v.citations ?? 0;
    const recent30d =
      extra.recent_30d_mentions ??
      v.recent_30d_mentions ??
      (citations >= 2 ? citations : v.sources?.includes("tiktok") ? 2 : citations);
    const hot30d =
      typeof extra.hot_30d === "boolean"
        ? extra.hot_30d
        : typeof v.hot_30d === "boolean"
          ? v.hot_30d
          : citations >= 2 || (v.sources?.includes("tiktok") ?? false);

    const igHandle = extra.instagram_handle || v.instagram_handle;
    const businessStatus: BusinessStatus =
      extra.business_status || v.business_status || "OPERATIONAL";

    const ytVideos = extra.youtube_videos || [];
    const baseThumb = thumbs[v.id] || ytVideos[0]?.thumbnailUrl;
    const extraPhotos: VenueFoodPhoto[] = [...(extra.photos || []), ...(v.photos || [])];
    const room = privateRoomFor({ city, id: v.id });
    if (room) extraPhotos.push({ url: room.image, caption: v.name + " dining room", credit: "Verified venue photo · " + v.name });
    if (baseThumb && !extraPhotos.some((p) => p.url === baseThumb)) {
      extraPhotos.unshift({
        url: baseThumb,
        caption: `${v.name} (${v.neighborhood || cfg.defaultNeighborhood})`,
        credit: "Verified venue photo"
      });
    }

    const tiktokVideos: VenueTikTokVideo[] = [
      ...(extra.tiktok_videos || []),
      ...(v.tiktok_videos || [])
    ];
    const instagramReels: VenueInstagramReel[] = [
      ...(extra.instagram_reels || []),
      ...(v.instagram_reels || [])
    ];

    const reviews: VenueReviewSnippet[] = [
      ...(extra.featured_reviews || []),
      ...(v.featured_reviews || [])
    ];
    if (reviews.length === 0 && v.recent_review_summary) {
      reviews.push({
        source: "google",
        author: "Google Reviews Synthesis",
        rating: v.google_rating ? Math.round(v.google_rating) : undefined,
        snippet: v.recent_review_summary,
        dateLabel: "Review date unknown"
      });
    }

    const sourcesSet = new Set(v.sources || []);
    if (tiktokVideos.length > 0) sourcesSet.add("tiktok");
    if (instagramReels.length > 0 || igHandle) sourcesSet.add("instagram");

    const rawEditorialRefs = [
      ...(extra.editorial_refs || []),
      ...(v.editorial_refs || [])
    ];
    const editorialRefs: VenueEditorialRef[] = [];
    const seenEditorial = new Set<string>();
    for (const ref of rawEditorialRefs) {
      if (!ref || !ref.url || !isSafeEditorialUrl(ref.url)) continue;
      const key = `${ref.slug}:${ref.url}`;
      if (seenEditorial.has(key)) continue;
      seenEditorial.add(key);
      editorialRefs.push({ ...ref });
    }
    if (editorialRefs.length > 0) {
      sourcesSet.add("editorial");
      if (editorialRefs.some((r) => r.slug === "broadsheet")) {
        sourcesSet.add("broadsheet");
      }
      if (
        editorialRefs.some(
          (r) => r.slug === "worlds_best_burgers" || r.slug === "burgerdudes"
        )
      ) {
        sourcesSet.add("worlds_best_burgers");
      }
      if (editorialRefs.some((r) => r.kind === "ranking" || r.kind === "hat")) {
        sourcesSet.add("awards");
      }
    }
    const broadsheetDirectUrl = editorialRefs.find(
      (r) => r.slug === "broadsheet"
    )?.url;

    const deal = v.deal
      ? {
          ...v.deal,
          ...(v.deal.platform_urls
            ? { platform_urls: { ...v.deal.platform_urls } }
            : {})
        }
      : undefined;
    const rawBookingMode = extra.booking_mode || v.booking_mode;
    const isWalkInOnly = rawBookingMode === "walk_in";
    const rawBookingUrl = isWalkInOnly
      ? undefined
      : extra.booking_url || v.booking_url;
    const rawBookingProvider = isWalkInOnly
      ? undefined
      : extra.booking_provider || v.booking_provider;
    const rawBookingEmbedType = isWalkInOnly
      ? undefined
      : extra.booking_embed_type || v.booking_embed_type;
    const rawBookingEmbedId = isWalkInOnly
      ? undefined
      : extra.booking_embed_id || v.booking_embed_id;
    const rawBookingEmbedUrl = isWalkInOnly
      ? undefined
      : extra.booking_embed_url || v.booking_embed_url;
    const rawBookingNote = extra.booking_note ?? v.booking_note;
    const placeId = extra.google_place_id || v.google_place_id;
    const hubPlaceQuery = CITY_HUB_PLACE_QUERIES[city];
    const googleMapsPlaceUrl = buildExactGoogleMapsUrl(
      v.lat,
      v.lng,
      v.name,
      placeId,
      v.address,
      v.neighborhood,
      city
    );
    const yelpAlias = extra.yelp_alias || v.yelp_alias;
    const opentableRid = extra.opentable_rid || v.opentable_rid;
    const opentableSlug = extra.opentable_slug || v.opentable_slug;
    const resySlug = extra.resy_slug || v.resy_slug;
    const zomatoUrl = extra.zomato_url || v.zomato_url;
    const tripadvisorUrl = extra.tripadvisor_url || v.tripadvisor_url;
    const foursquareId = extra.foursquare_id || v.foursquare_id;
    const integrations = extra.integrations || v.integrations;

    if (
      rawBookingProvider?.toLowerCase().includes("opentable") ||
      opentableRid ||
      integrations?.opentable
    ) {
      sourcesSet.add("opentable");
    }
    if (yelpAlias || integrations?.yelp?.rating) sourcesSet.add("yelp");
    if (zomatoUrl || integrations?.zomato?.rating) sourcesSet.add("zomato");
    if (foursquareId || integrations?.foursquare?.rating) sourcesSet.add("foursquare");
    if (tripadvisorUrl || integrations?.tripadvisor?.rating) sourcesSet.add("tripadvisor");

    const platformUrls = buildAllVenuePlatformUrls({
      name: v.name,
      neighborhood: v.neighborhood || cfg.defaultNeighborhood,
      address: v.address || cfg.defaultAddress,
      lat: v.lat,
      lng: v.lng,
      city,
      broadsheet_url: broadsheetDirectUrl,
      yelp_alias: yelpAlias,
      opentable_rid: opentableRid,
      opentable_slug: opentableSlug,
      resy_slug: resySlug,
      zomato_url: zomatoUrl,
      tripadvisor_url: tripadvisorUrl,
      foursquare_id: foursquareId
    });

    return {
      id: v.id,
      city,
      canonical_name: v.canonical_name || v.name,
      name: v.name,
      rank: v.rank ?? idx,
      tier: v.tier || "curated",
      citations,
      recent_30d_mentions: recent30d,
      hot_30d: hot30d,
      business_status: businessStatus,
      last_verified_label: extra.still_open_note || v.last_verified_label || "Last check unknown",
      category: v.category || "Dining",
      cuisine: v.cuisine || "Dining",
      neighborhood: v.neighborhood || cfg.defaultNeighborhood,
      address: v.address || cfg.defaultAddress,
      lat: v.lat,
      lng: v.lng,
      google_place_id: placeId,
      dist_km: v.dist_km ?? 0,
      walk_min: v.walk_min ?? 0,
      transit_label: v.transit_label || "",
      tips: v.tips || "",
      price: v.price,
      google_rating: v.google_rating,
      google_reviews: v.google_reviews,
      google_reviews_label: v.google_reviews_label,
      sentiment_score: v.sentiment_score,
      sentiment_label: v.sentiment_label,
      pros: v.pros || [],
      watch_out: v.watch_out,
      recent_review_summary: v.recent_review_summary,
      tiktok_buzz: v.tiktok_buzz,
      instagram_handle: igHandle,
      hours_summary: extra.hours_summary,
      hours_schedule: extra.hours_schedule,
      hours_verified: extra.hours_verified,
      busy_peak: extra.busy_peak,
      quiet_window: extra.quiet_window,
      busy_bars: extra.busy_bars,
      dietary_tags: extra.dietary_tags || [],
      booking_url: rawBookingUrl,
      booking_provider: rawBookingProvider,
      booking_mode: rawBookingMode,
      booking_embed_type: rawBookingEmbedType,
      booking_embed_id: rawBookingEmbedId,
      booking_embed_url: rawBookingEmbedUrl,
      booking_note: rawBookingNote,
      yelp_alias: yelpAlias,
      opentable_rid: opentableRid,
      opentable_slug: opentableSlug,
      resy_slug: resySlug,
      zomato_url: zomatoUrl,
      tripadvisor_url: tripadvisorUrl,
      foursquare_id: foursquareId,
      integrations,
      sources: Array.from(sourcesSet),
      handles: v.handles || [],
      creators: v.creators || [],
      deal,
      thumbnail: baseThumb || extraPhotos[0]?.url,
      photos: extraPhotos,
      tiktok_videos: tiktokVideos,
      instagram_reels: instagramReels,
      youtube_videos: ytVideos,
      featured_reviews: reviews,
      ...(editorialRefs.length > 0 ? { editorial_refs: editorialRefs } : {}),
      urls: {
        google_maps_exact: googleMapsPlaceUrl,
        directions_from_here: buildDirectDirectionsUrl(
          v.lat,
          v.lng,
          undefined,
          undefined,
          v.name,
          v.address,
          v.neighborhood,
          placeId,
          undefined,
          city
        ),
        directions_from_icc: buildDirectDirectionsUrl(
          v.lat,
          v.lng,
          cfg.center.lat,
          cfg.center.lng,
          v.name,
          v.address,
          v.neighborhood,
          placeId,
          hubPlaceQuery,
          city
        ),
        apple_maps: `https://maps.apple.com/?daddr=${v.lat.toFixed(6)},${v.lng.toFixed(6)}&q=${encodeURIComponent(v.name)}`,
        tiktok_search: buildTikTokPlaceUrl(
          v.name,
          v.neighborhood,
          city,
          extra.tiktok_place_url || v.tiktok_place_url,
          extra.tiktok_place_id || v.tiktok_place_id
        ),
        instagram_direct: buildNativeInstagramUrl(v.name, igHandle, city),
        google_reviews: googleMapsPlaceUrl,
        ...platformUrls
      }
    };
  });

  const realEvents: MeetupItem[] = (
    enriched.real_neurips_events ||
    enriched.real_events ||
    []
  ).map((ev) => ({ ...ev, city }));

  return {
    city,
    venues,
    lastSyncedLabel: rawMaster.last_synced_label || "Dec 6, 2026",
    threadCount: rawMaster.thread_count || 39,
    realEvents
  };
}

let cachedByCity: Record<CitySlug, CityAtlasBundle> | null = null;

export function loadMultiCityAtlasData(): {
  byCity: Record<CitySlug, CityAtlasBundle>;
  allVenues: Venue[];
} {
  if (!cachedByCity) {
    cachedByCity = {
      sydney: hydrateCityAtlas(
        "sydney",
        rawSydneyMasterJson,
        sydneyThumbsJson,
        sydneyEnrichedJson
      ),
      melbourne: hydrateCityAtlas(
        "melbourne",
        rawMelbourneMasterJson,
        melbourneThumbsJson,
        melbourneEnrichedJson
      )
    };
  }
  return {
    byCity: cachedByCity,
    allVenues: [...cachedByCity.sydney.venues, ...cachedByCity.melbourne.venues]
  };
}

export function loadAtlasData(city: CitySlug = "sydney"): CityAtlasBundle {
  const { byCity } = loadMultiCityAtlasData();
  return byCity[city] || byCity.sydney;
}

export function getInitialSnapshots(
  venues: Venue[],
  city: CitySlug = "sydney"
): SnapshotItem[] {
  const cfg = CITY_CONFIGS[city];
  const picked: Venue[] = [];
  for (const id of cfg.featuredSnapshotIds) {
    const v = venues.find((item) => item.id === id);
    if (v && (v.thumbnail || v.youtube_videos[0]?.thumbnailUrl)) {
      picked.push(v);
    }
  }
  if (picked.length < 6) {
    for (const v of venues) {
      if (picked.length >= 6) break;
      if (v.tier === "hq" || v.tier === "precinct") continue;
      if (picked.some((p) => p.id === v.id)) continue;
      if (v.thumbnail || v.youtube_videos[0]?.thumbnailUrl) {
        picked.push(v);
      }
    }
  }

  return picked.map((v) => {
    const firstHandle =
      v.handles[0]?.handle ||
      v.creators[0]?.handle ||
      (v.instagram_handle ? `@${v.instagram_handle}` : "@wheresgoodfood");
    const imageUrl = v.thumbnail || v.youtube_videos[0]?.thumbnailUrl || "";
    return {
      id: `snap-${v.id}`,
      city,
      authorName: firstHandle.replace(/^@/, ""),
      authorHandle: firstHandle,
      venueId: v.id,
      venueName: v.name,
      neighborhood: v.neighborhood,
      imageUrl,
      caption: v.pros[0]
        ? `Recommended for: ${v.pros[0]}. ${v.tips.slice(0, 110)}`
        : v.tips.slice(0, 130),
      vibeTag: v.hot_30d ? "Trending 30d" : v.cuisine,
      createdAtLabel: "Curated Dec 2026"
    };
  });
}

export function getInitialTableMatches(): TableMatchProfile[] {
  return [];
}
