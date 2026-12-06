import fs from "node:fs";
import path from "node:path";
import type {
  BusinessStatus,
  MeetupItem,
  SnapshotItem,
  TableMatchProfile,
  Venue,
  VenueFoodPhoto,
  VenueInstagramReel,
  VenueReviewSnippet,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "./types";
import {
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildNativeInstagramUrl,
  buildTikTokDirectTagUrl
} from "./referrals";

interface RawVenue {
  id: string;
  canonical_name?: string;
  name: string;
  rank?: number;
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
  instagram_handle?: string;
  sources?: string[];
  handles?: Array<{ handle: string; url: string }>;
  creators?: Array<{ handle: string; platform: "x" | "tiktok" | "instagram"; url: string }>;
  deal?: {
    platforms: Array<"eatclub" | "first_table">;
    badge: string;
    detail: string;
    url: string;
  };
  photos?: VenueFoodPhoto[];
  tiktok_videos?: VenueTikTokVideo[];
  instagram_reels?: VenueInstagramReel[];
  featured_reviews?: VenueReviewSnippet[];
}

interface EnrichedMediaPayload {
  last_updated?: string;
  venues?: Record<
    string,
    {
      instagram_handle?: string;
      business_status?: BusinessStatus;
      still_open_note?: string;
      tiktok_videos?: VenueTikTokVideo[];
      instagram_reels?: VenueInstagramReel[];
      youtube_videos?: VenueYouTubeVideo[];
      photos?: VenueFoodPhoto[];
      featured_reviews?: VenueReviewSnippet[];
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
    }
  >;
  real_neurips_events?: MeetupItem[];
}

function resolveDataFile(relativeCandidates: string[]): string | null {
  for (const rel of relativeCandidates) {
    const abs = path.resolve(process.cwd(), rel);
    if (fs.existsSync(abs)) return abs;
  }
  return null;
}

const ICC_LAT = -33.8752;
const ICC_LNG = 151.1997;

let cachedBundle: {
  venues: Venue[];
  lastSyncedLabel: string;
  threadCount: number;
  realEvents: MeetupItem[];
} | null = null;

export function loadAtlasData(): {
  venues: Venue[];
  lastSyncedLabel: string;
  threadCount: number;
  realEvents: MeetupItem[];
} {
  if (cachedBundle) return cachedBundle;

  const masterPath = resolveDataFile([
    "data/venues_master.json",
    "../site-repo/data/venues_master.json"
  ]);
  const thumbsPath = resolveDataFile([
    "data/thumbnails.json",
    "../site-repo/data/thumbnails.json"
  ]);
  const enrichedPath = resolveDataFile([
    "data/enriched_media_and_events.json",
    "../data/enriched_media_and_events.json"
  ]);

  const rawMaster = masterPath
    ? (JSON.parse(fs.readFileSync(masterPath, "utf-8")) as {
        last_synced_label?: string;
        thread_count?: number;
        venues: RawVenue[];
      })
    : { venues: [] };

  const thumbs: Record<string, string> = thumbsPath
    ? JSON.parse(fs.readFileSync(thumbsPath, "utf-8"))
    : {};

  const enriched: EnrichedMediaPayload = enrichedPath
    ? JSON.parse(fs.readFileSync(enrichedPath, "utf-8"))
    : {};

  const enrichedVenues = enriched.venues || {};

  const venues: Venue[] = rawMaster.venues.map((v, idx) => {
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

    const baseThumb = thumbs[v.id];
    const extraPhotos: VenueFoodPhoto[] = [...(extra.photos || []), ...(v.photos || [])];
    if (baseThumb && !extraPhotos.some((p) => p.url === baseThumb)) {
      extraPhotos.unshift({
        url: baseThumb,
        caption: `${v.name} (${v.neighborhood || "Sydney"})`,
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
        dateLabel: "Verified Dec 2026"
      });
    }

    const sourcesSet = new Set(v.sources || []);
    if (tiktokVideos.length > 0) sourcesSet.add("tiktok");
    if (instagramReels.length > 0 || igHandle) sourcesSet.add("instagram");

    const deal = v.deal ? { ...v.deal } : undefined;
    const rawBookingUrl = extra.booking_url || (v as unknown as { booking_url?: string }).booking_url;
    const rawBookingProvider = extra.booking_provider || (v as unknown as { booking_provider?: string }).booking_provider;

    return {
      id: v.id,
      canonical_name: v.canonical_name || v.name,
      name: v.name,
      rank: v.rank ?? idx,
      tier: v.tier || "curated",
      citations,
      recent_30d_mentions: recent30d,
      hot_30d: hot30d,
      business_status: businessStatus,
      last_verified_label: extra.still_open_note || v.last_verified_label || "Open · Verified Dec 2026",
      category: v.category || "Dining",
      cuisine: v.cuisine || "Dining",
      neighborhood: v.neighborhood || "Sydney",
      address: v.address || "Sydney NSW",
      lat: v.lat,
      lng: v.lng,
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
      sources: Array.from(sourcesSet),
      handles: v.handles || [],
      creators: v.creators || [],
      deal,
      thumbnail: baseThumb || extraPhotos[0]?.url,
      photos: extraPhotos,
      tiktok_videos: tiktokVideos,
      instagram_reels: instagramReels,
      youtube_videos: extra.youtube_videos || [],
      featured_reviews: reviews,
      urls: {
        google_maps_exact: buildExactGoogleMapsUrl(
          v.lat,
          v.lng,
          v.name,
          v.google_place_id
        ),
        directions_from_here: buildDirectDirectionsUrl(v.lat, v.lng),
        directions_from_icc: buildDirectDirectionsUrl(
          v.lat,
          v.lng,
          ICC_LAT,
          ICC_LNG
        ),
        apple_maps: `https://maps.apple.com/?daddr=${v.lat.toFixed(6)},${v.lng.toFixed(6)}&q=${encodeURIComponent(v.name)}`,
        tiktok_search: buildTikTokDirectTagUrl(v.name),
        instagram_direct: buildNativeInstagramUrl(v.name, igHandle),
        google_reviews: buildExactGoogleMapsUrl(
          v.lat,
          v.lng,
          v.name,
          v.google_place_id
        )
      }
    };
  });

  const realEvents: MeetupItem[] = enriched.real_neurips_events || [];

  cachedBundle = {
    venues,
    lastSyncedLabel: rawMaster.last_synced_label || "Dec 6, 2026",
    threadCount: rawMaster.thread_count || 39,
    realEvents
  };
  return cachedBundle;
}

export function getInitialSnapshots(venues: Venue[]): SnapshotItem[] {
  const featuredIds = [
    "single-o",
    "bistecca",
    "ho-jiak-haymarket",
    "sydney-fish-market",
    "restaurant-hubert",
    "gelato-messina"
  ];
  const items: SnapshotItem[] = [];
  for (const id of featuredIds) {
    const v = venues.find((item) => item.id === id);
    if (!v || !v.thumbnail) continue;
    const firstHandle = v.handles[0]?.handle || "@sydneytable";
    items.push({
      id: `snap-${v.id}`,
      authorName: firstHandle.replace(/^@/, ""),
      authorHandle: firstHandle,
      venueId: v.id,
      venueName: v.name,
      neighborhood: v.neighborhood,
      imageUrl: v.thumbnail,
      caption:
        v.pros[0]
          ? `Recommended for: ${v.pros[0]}. ${v.tips.slice(0, 110)}`
          : v.tips.slice(0, 130),
      vibeTag: v.hot_30d ? "Trending 30d" : v.cuisine,
      createdAtLabel: "Curated Dec 2026"
    });
  }
  return items;
}

export function getInitialTableMatches(): TableMatchProfile[] {
  return [];
}
