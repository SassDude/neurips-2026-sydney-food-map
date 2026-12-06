import { NextResponse } from "next/server";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readStreamTextBounded, validatePublicHttpTarget } from "@/lib/ssrf";
import { isSafeProviderUrl } from "@/lib/url-safety";
import {
  buildOpenTableUrl,
  formatOpenTableDateTime,
  isLikelyVenueMatch,
  parseOsmOverpassElements,
  type OverpassElementLike
} from "@/lib/integrations";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import type {
  OsmVenueAttributes,
  PlatformRatingSummary,
  Venue,
  VenueIntegrationsPayload,
  VenueReviewSnippet
} from "@/lib/types";

export const runtime = "nodejs";

const CACHE_TTL_MS = 6 * 60 * 60_000;
const OT_CACHE_TTL_MS = 5 * 60_000;
const OT_FAILURE_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 160;
const MAX_OT_CACHE_ENTRIES = 200;
const MAX_JSON_BYTES = 256_000;
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];

interface CachedStaticIntegrations {
  yelp?: PlatformRatingSummary;
  zomato?: PlatformRatingSummary;
  foursquare?: PlatformRatingSummary;
  tripadvisor?: PlatformRatingSummary;
  osm?: OsmVenueAttributes;
  reviews: VenueReviewSnippet[];
  fetchedAt: string;
  expiresAt: number;
}

type OpenTableSummaryResult = PlatformRatingSummary & {
  rid?: string;
  slug?: string;
};

const integrationCache = new Map<string, CachedStaticIntegrations>();
const inflightStaticLookups = new Map<string, Promise<CachedStaticIntegrations>>();
const otAvailabilityCache = new Map<
  string,
  { value: OpenTableSummaryResult; expiresAt: number }
>();
const inflightOtAvailability = new Map<
  string,
  Promise<OpenTableSummaryResult>
>();

function sanitizePathSegmentId(
  raw: string | undefined | null,
  pattern: RegExp = /^[A-Za-z0-9_-]{1,128}$/
): string | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s === "." || s === ".." || !pattern.test(s)) return null;
  return s;
}

function sanitizeOsmFallback(
  osm: OsmVenueAttributes | undefined
): OsmVenueAttributes | undefined {
  if (!osm) return undefined;
  let safeWebsite: string | undefined;
  if (typeof osm.website === "string" && osm.website.trim().length <= 500) {
    try {
      const u = new URL(osm.website.trim());
      if (u.protocol === "https:" && !u.username && !u.password) {
        safeWebsite = u.toString();
      }
    } catch {
      safeWebsite = undefined;
    }
  }
  return {
    ...osm,
    osmUrl: isSafeProviderUrl(osm.osmUrl, ["openstreetmap.org"])
      ? osm.osmUrl
      : undefined,
    website: safeWebsite
  };
}

function sanitizeSummaryFallback(
  summary: PlatformRatingSummary | undefined,
  allowedHosts: readonly string[],
  fallbackUrl: string
): PlatformRatingSummary | undefined {
  if (!summary) return undefined;
  return {
    ...summary,
    url: isSafeProviderUrl(summary.url, allowedHosts)
      ? summary.url
      : fallbackUrl
  };
}

function normalizeLookup(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

function matchCuratedVenue(venueIdParam: string, nameParam: string): Venue | undefined {
  const { allVenues } = loadMultiCityAtlasData();
  const cleanId = venueIdParam.trim();
  if (cleanId) {
    const byId = allVenues.find(
      (v) => v.id === cleanId && v.tier !== "hq" && v.tier !== "precinct"
    );
    if (byId) return byId;
  }
  const norm = normalizeLookup(nameParam);
  if (!norm || norm.length < 2 || norm.length > 90) return undefined;
  return allVenues.find(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      (normalizeLookup(v.name) === norm || normalizeLookup(v.canonical_name) === norm)
  );
}

async function fetchJsonBounded<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 7000
): Promise<T | null> {
  const resp = await fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!resp.ok) return null;
  const text = await readStreamTextBounded(resp, MAX_JSON_BYTES);
  return JSON.parse(text) as T;
}

async function fetchOsmForVenue(venue: Venue): Promise<OsmVenueAttributes | undefined> {
  const query = `[out:json][timeout:5];(node["name"](around:85,${venue.lat.toFixed(6)},${venue.lng.toFixed(6)});way["name"](around:85,${venue.lat.toFixed(6)},${venue.lng.toFixed(6)}););out center tags 12;`;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const json = await fetchJsonBounded<{ elements?: OverpassElementLike[] }>(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "wheresgood-food-atlas/1.0 (+https://wheresgood.food)"
          },
          body: `data=${encodeURIComponent(query)}`
        },
        6000
      );
      if (!json?.elements) continue;
      const parsed = parseOsmOverpassElements(
        json.elements,
        venue.name.split("(")[0].trim(),
        venue.lat,
        venue.lng
      );
      if (parsed) return parsed;
    } catch {
      // Try next public Overpass mirror
    }
  }
  return undefined;
}

async function fetchYelpForVenue(venue: Venue): Promise<{
  summary?: PlatformRatingSummary;
  reviews: VenueReviewSnippet[];
}> {
  const fallbackSummary = sanitizeSummaryFallback(
    venue.integrations?.yelp,
    ["yelp.com", "yelp.com.au"],
    venue.urls.yelp_search
  );
  const apiKey = process.env.YELP_API_KEY?.trim();
  if (!apiKey) {
    return {
      summary: fallbackSummary,
      reviews: []
    };
  }

  try {
    const cleanName = venue.name.split("(")[0].trim();
    const searchUrl =
      `https://api.yelp.com/v3/businesses/search?term=${encodeURIComponent(cleanName)}` +
      `&latitude=${venue.lat.toFixed(6)}&longitude=${venue.lng.toFixed(6)}&radius=400&limit=4`;

    const searchData = await fetchJsonBounded<{
      businesses?: Array<{
        id?: string;
        alias?: string;
        name?: string;
        rating?: number;
        review_count?: number;
        price?: string;
        url?: string;
        is_closed?: boolean;
        categories?: Array<{ title?: string }>;
        transactions?: string[];
      }>;
    }>(searchUrl, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json"
      }
    });

    const match = (searchData?.businesses || []).find(
      (b) => b.name && isLikelyVenueMatch(cleanName, b.name)
    );
    const yelpId = sanitizePathSegmentId(match?.id);
    if (!match || !yelpId) {
      return { summary: fallbackSummary, reviews: [] };
    }

    const safeUrl = isSafeProviderUrl(match.url, ["yelp.com", "yelp.com.au"])
      ? match.url!
      : venue.urls.yelp_search;

    const reviews: VenueReviewSnippet[] = [];
    try {
      const revData = await fetchJsonBounded<{
        reviews?: Array<{
          rating?: number;
          text?: string;
          time_created?: string;
          url?: string;
          user?: { name?: string };
        }>;
      }>(
        `https://api.yelp.com/v3/businesses/${encodeURIComponent(yelpId)}/reviews?limit=3&sort_by=yelp_sort`,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json"
          }
        },
        5000
      );

      for (const r of revData?.reviews || []) {
        const txt = (r.text || "").replace(/\s+/g, " ").trim();
        if (!txt) continue;
        reviews.push({
          source: "yelp",
          author: (r.user?.name || "Yelp Diner").slice(0, 80),
          rating: typeof r.rating === "number" ? r.rating : undefined,
          snippet: txt.slice(0, 280),
          dateLabel: r.time_created ? r.time_created.slice(0, 10) : "Yelp Live",
          url: isSafeProviderUrl(r.url, ["yelp.com", "yelp.com.au"])
            ? r.url
            : safeUrl
        });
      }
    } catch {
      // Review excerpt fetch is optional
    }

    return {
      summary: {
        provider: "yelp",
        rating: typeof match.rating === "number" ? match.rating : undefined,
        maxRating: 5,
        reviewCount:
          typeof match.review_count === "number" ? match.review_count : undefined,
        price: match.price,
        url: safeUrl,
        status: "live",
        statusNote: "Live Yelp Fusion",
        isClosed: Boolean(match.is_closed),
        categories: (match.categories || [])
          .map((c) => c.title || "")
          .filter(Boolean)
          .slice(0, 3),
        transactions: match.transactions?.slice(0, 3),
        lastFetchedAt: new Date().toISOString()
      },
      reviews
    };
  } catch {
    return { summary: fallbackSummary, reviews: [] };
  }
}

async function fetchFoursquareForVenue(venue: Venue): Promise<{
  summary?: PlatformRatingSummary;
  reviews: VenueReviewSnippet[];
}> {
  const fallbackSummary = sanitizeSummaryFallback(
    venue.integrations?.foursquare,
    ["foursquare.com"],
    venue.urls.foursquare_search
  );
  const apiKey = process.env.FSQ_API_KEY?.trim();
  if (!apiKey) {
    return { summary: fallbackSummary, reviews: [] };
  }

  try {
    const cleanName = venue.name.split("(")[0].trim();
    const searchUrl =
      `https://places-api.foursquare.com/places/search?query=${encodeURIComponent(cleanName)}` +
      `&ll=${venue.lat.toFixed(6)},${venue.lng.toFixed(6)}&radius=400&limit=4`;

    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "X-Places-Api-Version": "2025-06-17",
      Accept: "application/json"
    };

    const data = await fetchJsonBounded<{
      results?: Array<{
        fsq_place_id?: string;
        fsq_id?: string;
        name?: string;
        rating?: number;
        stats?: { total_ratings?: number; total_tips?: number };
        price?: number;
        website?: string;
        tastes?: string[];
        categories?: Array<{ name?: string }>;
      }>;
    }>(searchUrl, { headers });

    const match = (data?.results || []).find(
      (p) => p.name && isLikelyVenueMatch(cleanName, p.name)
    );
    const fsqId = sanitizePathSegmentId(match?.fsq_place_id || match?.fsq_id);
    if (!match || !fsqId) {
      return { summary: fallbackSummary, reviews: [] };
    }

    const reviews: VenueReviewSnippet[] = [];
    try {
      const tipsResp = await fetchJsonBounded<{
        results?: Array<{
          text?: string;
          created_at?: string;
        }>;
      }>(
        `https://places-api.foursquare.com/places/${encodeURIComponent(fsqId)}/tips?limit=3`,
        { headers },
        5000
      );
      const tipsArr = Array.isArray(tipsResp)
        ? (tipsResp as Array<{ text?: string; created_at?: string }>)
        : tipsResp?.results || [];
      for (const tip of tipsArr) {
        const txt = (tip.text || "").replace(/\s+/g, " ").trim();
        if (!txt) continue;
        reviews.push({
          source: "foursquare",
          author: "Foursquare Local Tip",
          snippet: txt.slice(0, 260),
          dateLabel: tip.created_at ? tip.created_at.slice(0, 10) : "Foursquare",
          url: `https://foursquare.com/v/${encodeURIComponent(fsqId)}`
        });
      }
    } catch {
      // Optional tips call
    }

    const priceStr =
      typeof match.price === "number" && match.price >= 1 && match.price <= 4
        ? "$".repeat(match.price)
        : undefined;

    return {
      summary: {
        provider: "foursquare",
        rating: typeof match.rating === "number" ? match.rating : undefined,
        maxRating: 10,
        reviewCount: match.stats?.total_ratings ?? match.stats?.total_tips,
        price: priceStr,
        url: `https://foursquare.com/v/${encodeURIComponent(fsqId)}`,
        status: "live",
        statusNote: "Live Foursquare Places",
        categories: (match.categories || [])
          .map((c) => c.name || "")
          .filter(Boolean)
          .slice(0, 3),
        tastes: (match.tastes || []).slice(0, 4),
        lastFetchedAt: new Date().toISOString()
      },
      reviews
    };
  } catch {
    return { summary: fallbackSummary, reviews: [] };
  }
}

async function fetchTripAdvisorForVenue(venue: Venue): Promise<{
  summary?: PlatformRatingSummary;
  reviews: VenueReviewSnippet[];
}> {
  const fallbackSummary = sanitizeSummaryFallback(
    venue.integrations?.tripadvisor,
    ["tripadvisor.com", "tripadvisor.com.au"],
    venue.urls.tripadvisor_search
  );
  const apiKey = process.env.TRIPADVISOR_API_KEY?.trim();
  if (!apiKey) {
    return { summary: fallbackSummary, reviews: [] };
  }

  const baseRaw =
    process.env.TRIPADVISOR_API_BASE?.trim() ||
    "https://api.content.tripadvisor.com/api/v1";

  try {
    const validated = await validatePublicHttpTarget(baseRaw);
    if (validated.url.protocol !== "https:") {
      return { summary: fallbackSummary, reviews: [] };
    }
    const base = validated.url.toString().replace(/\/+$/, "");
    const cleanName = venue.name.split("(")[0].trim();

    const searchData = await fetchJsonBounded<{
      data?: Array<{ location_id?: string; name?: string }>;
    }>(
      `${base}/location/search?key=${encodeURIComponent(apiKey)}&searchQuery=${encodeURIComponent(cleanName)}&latLong=${venue.lat.toFixed(5)},${venue.lng.toFixed(5)}&category=restaurants&language=en`,
      { headers: { Accept: "application/json" } }
    );

    const match = (searchData?.data || []).find(
      (loc) => loc.name && isLikelyVenueMatch(cleanName, loc.name) && loc.location_id
    );
    const taLocId = sanitizePathSegmentId(match?.location_id, /^\d{1,16}$/);
    if (!match || !taLocId) {
      return { summary: fallbackSummary, reviews: [] };
    }

    const details = await fetchJsonBounded<{
      rating?: string | number;
      num_reviews?: string | number;
      price_level?: string;
      web_url?: string;
    }>(
      `${base}/location/${encodeURIComponent(taLocId)}/details?key=${encodeURIComponent(apiKey)}&language=en&currency=AUD`,
      { headers: { Accept: "application/json" } },
      5000
    );

    const safeUrl = isSafeProviderUrl(details?.web_url, [
      "tripadvisor.com",
      "tripadvisor.com.au"
    ])
      ? details!.web_url!
      : venue.urls.tripadvisor_search;

    const reviews: VenueReviewSnippet[] = [];
    try {
      const revJson = await fetchJsonBounded<{
        data?: Array<{
          rating?: number;
          text?: string;
          title?: string;
          published_date?: string;
          url?: string;
          user?: { username?: string };
        }>;
      }>(
        `${base}/location/${encodeURIComponent(taLocId)}/reviews?key=${encodeURIComponent(apiKey)}&language=en`,
        { headers: { Accept: "application/json" } },
        5000
      );
      for (const r of (revJson?.data || []).slice(0, 3)) {
        const txt = (r.text || r.title || "").replace(/\s+/g, " ").trim();
        if (!txt) continue;
        reviews.push({
          source: "tripadvisor",
          author: (r.user?.username || "TripAdvisor Reviewer").slice(0, 80),
          rating: typeof r.rating === "number" ? r.rating : undefined,
          snippet: txt.slice(0, 280),
          dateLabel: r.published_date ? r.published_date.slice(0, 10) : "TripAdvisor",
          url: isSafeProviderUrl(r.url, ["tripadvisor.com", "tripadvisor.com.au"])
            ? r.url
            : safeUrl
        });
      }
    } catch {
      // Optional reviews call
    }

    const ratingNum = details?.rating !== undefined ? Number(details.rating) : NaN;
    const countNum =
      details?.num_reviews !== undefined ? Number(details.num_reviews) : NaN;

    return {
      summary: {
        provider: "tripadvisor",
        rating: Number.isFinite(ratingNum) ? ratingNum : undefined,
        maxRating: 5,
        reviewCount: Number.isFinite(countNum) ? countNum : undefined,
        price: details?.price_level,
        url: safeUrl,
        status: "live",
        statusNote: "Live TripAdvisor",
        lastFetchedAt: new Date().toISOString()
      },
      reviews
    };
  } catch {
    return { summary: fallbackSummary, reviews: [] };
  }
}

async function fetchZomatoForVenue(venue: Venue): Promise<{
  summary: PlatformRatingSummary;
  reviews: VenueReviewSnippet[];
}> {
  const apiUrl = process.env.ZOMATO_API_URL?.trim();
  const apiKey = process.env.ZOMATO_API_KEY?.trim();

  if (apiUrl && apiKey) {
    try {
      const validated = await validatePublicHttpTarget(apiUrl);
      if (validated.url.protocol === "https:") {
        const cleanName = venue.name.split("(")[0].trim();
        const endpoint = `${validated.url.toString().replace(/\/+$/, "")}/search?q=${encodeURIComponent(cleanName)}&lat=${venue.lat.toFixed(6)}&lon=${venue.lng.toFixed(6)}&count=3`;
        const data = await fetchJsonBounded<{
          restaurants?: Array<{
            restaurant?: {
              name?: string;
              url?: string;
              cuisines?: string;
              price_range?: number;
              user_rating?: {
                aggregate_rating?: string | number;
                votes?: string | number;
                rating_text?: string;
              };
            };
          }>;
        }>(endpoint, {
          headers: {
            "user-key": apiKey,
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json"
          }
        });

        const match = (data?.restaurants || [])
          .map((item) => item.restaurant)
          .find((r) => r?.name && isLikelyVenueMatch(cleanName, r.name));

        if (match) {
          const rNum = Number(match.user_rating?.aggregate_rating);
          const votes = Number(match.user_rating?.votes);
          const safeUrl = isSafeProviderUrl(match.url, ["zomato.com"])
            ? match.url!
            : venue.urls.zomato_search;
          return {
            summary: {
              provider: "zomato",
              rating: Number.isFinite(rNum) && rNum > 0 ? rNum : undefined,
              maxRating: 5,
              reviewCount: Number.isFinite(votes) ? votes : undefined,
              price:
                typeof match.price_range === "number" && match.price_range >= 1
                  ? "$".repeat(Math.min(4, match.price_range))
                  : undefined,
              url: safeUrl,
              status: "live",
              statusNote: match.user_rating?.rating_text || "Live Zomato Partner",
              categories: match.cuisines
                ? match.cuisines.split(",").map((s) => s.trim()).slice(0, 3)
                : undefined,
              lastFetchedAt: new Date().toISOString()
            },
            reviews: []
          };
        }
      }
    } catch {
      // Fall back to cached or honest AU status below
    }
  }

  if (venue.integrations?.zomato) {
    return {
      summary: {
        ...venue.integrations.zomato,
        url: isSafeProviderUrl(venue.integrations.zomato.url, ["zomato.com"])
          ? venue.integrations.zomato.url
          : venue.urls.zomato_search
      },
      reviews: []
    };
  }

  return {
    summary: {
      provider: "zomato",
      url: venue.urls.zomato_search,
      status: "unavailable_in_region",
      statusNote: "Zomato exited AU · archive/global link & partner hook ready"
    },
    reviews: []
  };
}

async function fetchOpenTableSummary(
  venue: Venue,
  dateTimeLocal: string | undefined,
  covers: number
): Promise<OpenTableSummaryResult> {
  const normalizedDt = formatOpenTableDateTime(dateTimeLocal);
  const url = buildOpenTableUrl(venue, { dateTimeLocal: normalizedDt, covers });
  const safeRid = sanitizePathSegmentId(venue.opentable_rid, /^\d{1,12}$/);
  const apiBase = process.env.OPENTABLE_API_BASE?.trim();
  const apiKey = process.env.OPENTABLE_API_KEY?.trim();

  if (apiBase && apiKey && safeRid) {
    const cacheKey = `${venue.id}:${covers}:${normalizedDt}`;
    const cached = otAvailabilityCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.value;
    }

    let pending = inflightOtAvailability.get(cacheKey);
    if (!pending) {
      pending = (async (): Promise<OpenTableSummaryResult> => {
        try {
          const validated = await validatePublicHttpTarget(apiBase);
          if (validated.url.protocol === "https:") {
            const base = validated.url.toString().replace(/\/+$/, "");
            const slotResp = await fetchJsonBounded<{
              availability?: Array<{ dateTime?: string; time?: string }>;
              slots?: string[];
              rating?: number;
              reviewCount?: number;
            }>(
              `${base}/restaurants/${encodeURIComponent(safeRid)}/availability?party_size=${covers}&date_time=${encodeURIComponent(normalizedDt)}`,
              {
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  Accept: "application/json"
                }
              },
              5000
            );
            if (slotResp) {
              const slots = (
                slotResp.slots ||
                (slotResp.availability || [])
                  .map((a) => a.time || a.dateTime || "")
                  .filter(Boolean)
              ).slice(0, 6);
              const liveResult: OpenTableSummaryResult = {
                provider: "opentable",
                rid: safeRid,
                slug: venue.opentable_slug,
                rating:
                  typeof slotResp.rating === "number"
                    ? slotResp.rating
                    : venue.integrations?.opentable?.rating,
                maxRating: 5,
                reviewCount:
                  typeof slotResp.reviewCount === "number"
                    ? slotResp.reviewCount
                    : venue.integrations?.opentable?.reviewCount,
                url,
                status: "live",
                statusNote:
                  slots.length > 0
                    ? `${slots.length} live slots for ${covers} guests`
                    : `OpenTable live check (${covers} guests)`,
                availableSlots: slots,
                lastFetchedAt: new Date().toISOString()
              };
              if (otAvailabilityCache.size >= MAX_OT_CACHE_ENTRIES) {
                const oldest = otAvailabilityCache.keys().next().value;
                if (oldest) otAvailabilityCache.delete(oldest);
              }
              otAvailabilityCache.set(cacheKey, {
                value: liveResult,
                expiresAt: Date.now() + OT_CACHE_TTL_MS
              });
              return liveResult;
            }
          }
        } catch {
          // Fallback to deep-link below
        }
        const fallbackResult: OpenTableSummaryResult = {
          provider: "opentable",
          rid: safeRid,
          slug: venue.opentable_slug,
          rating: venue.integrations?.opentable?.rating,
          maxRating: 5,
          reviewCount: venue.integrations?.opentable?.reviewCount,
          url,
          status: venue.integrations?.opentable ? "cached" : "deep_link",
          statusNote: `Direct RID ${safeRid} · ${covers} guests`
        };
        if (otAvailabilityCache.size >= MAX_OT_CACHE_ENTRIES) {
          const oldest = otAvailabilityCache.keys().next().value;
          if (oldest) otAvailabilityCache.delete(oldest);
        }
        otAvailabilityCache.set(cacheKey, {
          value: fallbackResult,
          expiresAt: Date.now() + OT_FAILURE_CACHE_TTL_MS
        });
        return fallbackResult;
      })().finally(() => {
        inflightOtAvailability.delete(cacheKey);
      });
      inflightOtAvailability.set(cacheKey, pending);
    }
    return pending;
  }

  return {
    provider: "opentable",
    rid: venue.opentable_rid,
    slug: venue.opentable_slug,
    rating: venue.integrations?.opentable?.rating,
    maxRating: 5,
    reviewCount: venue.integrations?.opentable?.reviewCount,
    url,
    status: venue.integrations?.opentable ? "cached" : "deep_link",
    statusNote: venue.opentable_rid
      ? `Direct RID ${venue.opentable_rid} · ${covers} guests`
      : `Live Sydney OpenTable search · ${covers} guests`
  };
}

async function resolveStaticIntegrations(
  venue: Venue
): Promise<CachedStaticIntegrations> {
  const cached = integrationCache.get(venue.id);
  if (cached && Date.now() < cached.expiresAt) {
    return cached;
  }

  let pending = inflightStaticLookups.get(venue.id);
  if (!pending) {
    pending = (async (): Promise<CachedStaticIntegrations> => {
      const [osmRes, yelpRes, fsqRes, taRes, zomatoRes] =
        await Promise.allSettled([
          fetchOsmForVenue(venue),
          fetchYelpForVenue(venue),
          fetchFoursquareForVenue(venue),
          fetchTripAdvisorForVenue(venue),
          fetchZomatoForVenue(venue)
        ]);

      const reviews: VenueReviewSnippet[] = [];
      const yelp =
        yelpRes.status === "fulfilled"
          ? yelpRes.value
          : {
              summary: sanitizeSummaryFallback(
                venue.integrations?.yelp,
                ["yelp.com", "yelp.com.au"],
                venue.urls.yelp_search
              ),
              reviews: []
            };
      const fsq =
        fsqRes.status === "fulfilled"
          ? fsqRes.value
          : {
              summary: sanitizeSummaryFallback(
                venue.integrations?.foursquare,
                ["foursquare.com"],
                venue.urls.foursquare_search
              ),
              reviews: []
            };
      const ta =
        taRes.status === "fulfilled"
          ? taRes.value
          : {
              summary: sanitizeSummaryFallback(
                venue.integrations?.tripadvisor,
                ["tripadvisor.com", "tripadvisor.com.au"],
                venue.urls.tripadvisor_search
              ),
              reviews: []
            };
      const zom =
        zomatoRes.status === "fulfilled"
          ? zomatoRes.value
          : {
              summary: sanitizeSummaryFallback(
                venue.integrations?.zomato,
                ["zomato.com"],
                venue.urls.zomato_search
              ),
              reviews: []
            };
      const osm =
        osmRes.status === "fulfilled" && osmRes.value
          ? osmRes.value
          : sanitizeOsmFallback(venue.integrations?.osm);

      reviews.push(...yelp.reviews, ...ta.reviews, ...fsq.reviews, ...zom.reviews);

      const result: CachedStaticIntegrations = {
        osm,
        yelp: yelp.summary || {
          provider: "yelp",
          url: venue.urls.yelp_search,
          status: "deep_link",
          statusNote: "Open Yelp AU search"
        },
        foursquare: fsq.summary || {
          provider: "foursquare",
          url: venue.urls.foursquare_search,
          status: "deep_link",
          statusNote: "Open Foursquare city guide"
        },
        tripadvisor: ta.summary || {
          provider: "tripadvisor",
          url: venue.urls.tripadvisor_search,
          status: "deep_link",
          statusNote: "Open TripAdvisor AU"
        },
        zomato: zom.summary,
        reviews,
        fetchedAt: new Date().toISOString(),
        expiresAt: Date.now() + CACHE_TTL_MS
      };

      if (integrationCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = integrationCache.keys().next().value;
        if (oldest) integrationCache.delete(oldest);
      }
      integrationCache.set(venue.id, result);
      return result;
    })().finally(() => {
      inflightStaticLookups.delete(venue.id);
    });
    inflightStaticLookups.set(venue.id, pending);
  }

  return pending;
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`venue-integrations:${clientIp}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many integration requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const venue = matchCuratedVenue(
    searchParams.get("venueId") || "",
    searchParams.get("name") || ""
  );

  if (!venue) {
    return NextResponse.json({ error: "Venue not found." }, { status: 404 });
  }

  const dateTimeParam = formatOpenTableDateTime(
    searchParams.get("dateTime") || undefined
  );
  const coversRaw = Number(searchParams.get("covers") || "2");
  const covers = Number.isFinite(coversRaw)
    ? Math.max(1, Math.min(20, Math.round(coversRaw)))
    : 2;

  try {
    const [staticData, opentable] = await Promise.all([
      resolveStaticIntegrations(venue),
      fetchOpenTableSummary(venue, dateTimeParam, covers)
    ]);

    const payload: VenueIntegrationsPayload = {
      venueId: venue.id,
      yelp: staticData.yelp,
      zomato: staticData.zomato,
      opentable,
      foursquare: staticData.foursquare,
      tripadvisor: staticData.tripadvisor,
      osm: staticData.osm,
      reviews: staticData.reviews,
      configuredProviders: {
        yelp: Boolean(process.env.YELP_API_KEY?.trim()),
        zomato: Boolean(
          process.env.ZOMATO_API_URL?.trim() && process.env.ZOMATO_API_KEY?.trim()
        ),
        opentable: Boolean(
          process.env.OPENTABLE_API_BASE?.trim() &&
            process.env.OPENTABLE_API_KEY?.trim()
        ),
        foursquare: Boolean(process.env.FSQ_API_KEY?.trim()),
        tripadvisor: Boolean(process.env.TRIPADVISOR_API_KEY?.trim()),
        googlePlaces: Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim()),
        osm: true
      },
      fetchedAt: staticData.fetchedAt
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200"
      }
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to load venue integrations right now." },
      { status: 500 }
    );
  }
}
