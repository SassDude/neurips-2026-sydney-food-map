import { NextResponse } from "next/server";
import { z } from "zod";
import { CITY_CONFIGS, normalizeCitySlug, type CitySlug } from "@/lib/cities";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded, readStreamTextBounded } from "@/lib/ssrf";
import {
  extractTikTokAuthorHandle,
  isAllowedTikTokThumbnailUrl,
  parseDiningPlatformUrl,
  parseSupportedSocialPost,
  parseTikTokCollectionUrl,
  resolveTikTokSourceUrl,
  type DiningPlatform,
  type SocialPlatform
} from "@/lib/url-safety";
import { isLikelyVenueMatch } from "@/lib/integrations";
import { loadMultiCityAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";

const BodySchema = z.object({
  url: z.string().trim().min(8).max(600),
  note: z.string().max(400).optional(),
  city: z.enum(["sydney", "melbourne"]).optional()
});

interface ParsedSocialResult {
  platform: SocialPlatform | DiningPlatform;
  sourceUrl?: string;
  videoId?: string;
  reelShortcode?: string;
  isCollection?: boolean;
  collectionOwner?: string;
  collectionName?: string;
  embedUrl?: string;
  authorName?: string;
  caption?: string;
  thumbnailUrl?: string;
  matchedVenueId?: string;
  matchedVenueName?: string;
  matchedVenueCity?: CitySlug;
  geocodedCandidate?: {
    city: CitySlug;
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 200;
const MAX_UPSTREAM_JSON_BYTES = 256_000;

const tiktokCache = new Map<
  string,
  CacheEntry<{
    caption?: string;
    authorName?: string;
    authorHandle?: string;
    thumbnailUrl?: string;
    videoId?: string;
  }>
>();

const photonCache = new Map<
  string,
  CacheEntry<ParsedSocialResult["geocodedCandidate"] | null>
>();

function setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function getBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

const MELBOURNE_HINT_TERMS = [
  "melbourne",
  "fitzroy",
  "collingwood",
  "carlton",
  "south yarra",
  "prahran",
  "windsor",
  "st kilda",
  "brunswick",
  "footscray",
  "richmond",
  "southbank",
  "flinders"
];

function resolveTargetCity(preferred: CitySlug, haystack: string): CitySlug {
  const lower = haystack.toLowerCase();
  if (MELBOURNE_HINT_TERMS.some((term) => lower.includes(term))) {
    return "melbourne";
  }
  return preferred;
}

function inCityBounds(city: CitySlug, lat: number, lng: number): boolean {
  const b = CITY_CONFIGS[city].bounds;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= b.minLat &&
    lat <= b.maxLat &&
    lng >= b.minLng &&
    lng <= b.maxLng
  );
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`parse-social:${clientIp}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many social import requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const rawBody = await readRequestTextBounded(request, 8192);
    const json = JSON.parse(rawBody);
    const parsed = BodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            "Please paste a valid TikTok, Instagram, X, Yelp, OpenTable, Zomato, Resy, TripAdvisor, or Foursquare URL."
        },
        { status: 400 }
      );
    }

    const preferredCity = normalizeCitySlug(parsed.data.city);
    const note = parsed.data.note?.trim();

    const collection = parseTikTokCollectionUrl(parsed.data.url);
    if (collection) {
      return NextResponse.json({
        platform: "tiktok",
        sourceUrl: collection.sourceUrl,
        isCollection: true,
        collectionOwner: collection.owner,
        collectionName: collection.name,
        authorName: `@${collection.owner}`,
        caption:
          note ||
          `TikTok collection "${collection.name}" by @${collection.owner} (use scripts/sync_from_social.py --collection to batch import venues).`
      } satisfies ParsedSocialResult);
    }

    const post = parseSupportedSocialPost(parsed.data.url);
    const diningPost = post ? null : parseDiningPlatformUrl(parsed.data.url);
    if (!post && !diningPost) {
      return NextResponse.json(
        {
          error:
            "Please paste a valid https:// post or venue URL from TikTok, Instagram, X, Yelp, OpenTable, Zomato, SevenRooms, Resy, TripAdvisor, or Foursquare."
        },
        { status: 400 }
      );
    }

    const effectiveNote = note || diningPost?.extractedNameHint;
    const result: ParsedSocialResult = {
      platform: post ? post.platform : diningPost!.platform
    };

    if (post && post.platform === "tiktok") {
      const cacheKey = post.oembedTargetUrl;
      let ttMeta = getBoundedCache(tiktokCache, cacheKey);

      if (!ttMeta) {
        try {
          const oembedResp = await fetch(
            `https://www.tiktok.com/oembed?url=${encodeURIComponent(post.oembedTargetUrl)}`,
            {
              headers: { "User-Agent": "SydneyTableBot/1.0" },
              signal: AbortSignal.timeout(8000)
            }
          );
          if (oembedResp.ok) {
            const oembedText = await readStreamTextBounded(
              oembedResp,
              MAX_UPSTREAM_JSON_BYTES
            );
            const oembed = JSON.parse(oembedText) as {
              title?: string;
              author_name?: string;
              author_unique_id?: string;
              author_url?: string;
              thumbnail_url?: string;
              embed_product_id?: string;
            };
            const validProductId =
              typeof oembed.embed_product_id === "string" &&
              /^\d{10,24}$/.test(oembed.embed_product_id)
                ? oembed.embed_product_id
                : undefined;
            const validThumb = isAllowedTikTokThumbnailUrl(oembed.thumbnail_url)
              ? oembed.thumbnail_url
              : undefined;
            ttMeta = {
              caption:
                typeof oembed.title === "string"
                  ? oembed.title.slice(0, 300)
                  : undefined,
              authorName:
                typeof oembed.author_name === "string"
                  ? oembed.author_name.slice(0, 80)
                  : undefined,
              authorHandle: extractTikTokAuthorHandle(
                oembed.author_url,
                oembed.author_unique_id
              ),
              thumbnailUrl: validThumb,
              videoId: validProductId || post.videoId
            };
            setBoundedCache(tiktokCache, cacheKey, ttMeta);
          }
        } catch {
          // Non-fatal oEmbed lookup error; fall back to validated pathname ID
        }
      }

      const vid = ttMeta?.videoId || post.videoId;
      if (!vid || !/^\d{10,24}$/.test(vid)) {
        return NextResponse.json(
          { error: "Could not resolve a valid TikTok video post ID from that URL." },
          { status: 400 }
        );
      }
      result.videoId = vid;
      result.sourceUrl = resolveTikTokSourceUrl({
        videoId: vid,
        isShortLink: post.isShortLink,
        oembedTargetUrl: post.oembedTargetUrl,
        providerAuthorHandle: ttMeta?.authorHandle
      });
      result.embedUrl = `https://www.tiktok.com/embed/v2/${vid}`;
      result.caption = ttMeta?.caption || note || "";
      result.authorName = ttMeta?.authorName;
      result.thumbnailUrl = ttMeta?.thumbnailUrl;
    } else if (post && post.platform === "instagram") {
      result.reelShortcode = post.shortcode;
      result.sourceUrl = post.sourceUrl;
      result.embedUrl = post.embedUrl;
      result.caption = note || "";
    } else if (post) {
      result.sourceUrl = post.sourceUrl;
      result.caption = note || "";
    } else if (diningPost) {
      result.sourceUrl = diningPost.sourceUrl;
      result.caption = effectiveNote || "";
    }

    const haystack = `${result.caption || ""} ${effectiveNote || ""} ${result.sourceUrl || ""}`.toLowerCase();
    const inferredCity = parsed.data.city
      ? preferredCity
      : resolveTargetCity(preferredCity, haystack);
    const { allVenues } = loadMultiCityAtlasData();
    const orderedVenues = [
      ...allVenues.filter((v) => v.city === inferredCity),
      ...allVenues.filter((v) => v.city !== inferredCity)
    ];
    const matched = orderedVenues.find((v) => {
      if (v.tier === "hq" || v.tier === "precinct") return false;
      const nameHit = haystack.includes(v.name.toLowerCase());
      const igHit =
        v.instagram_handle &&
        haystack.includes(v.instagram_handle.replace(/^@/, "").toLowerCase());
      const hintHit =
        Boolean(effectiveNote && effectiveNote.length >= 3) &&
        isLikelyVenueMatch(v.name, effectiveNote!);
      return nameHit || Boolean(igHit) || hintHit;
    });

    if (matched) {
      result.matchedVenueId = matched.id;
      result.matchedVenueName = matched.name;
      result.matchedVenueCity = matched.city;
    } else if (effectiveNote && effectiveNote.length >= 3) {
      const cfg = CITY_CONFIGS[inferredCity];
      const geoKey = `${inferredCity}:${effectiveNote.toLowerCase()}`;
      let cachedGeo = getBoundedCache(photonCache, geoKey);
      if (cachedGeo === undefined) {
        cachedGeo = null;
        try {
          const arcgisParams = new URLSearchParams({
            f: "json",
            singleLine: `${effectiveNote} ${cfg.name} Australia`,
            category: "Food,Nightlife Spot",
            countryCode: "AUS",
            location: `${cfg.center.lng},${cfg.center.lat}`,
            searchExtent: `${cfg.bounds.minLng},${cfg.bounds.minLat},${cfg.bounds.maxLng},${cfg.bounds.maxLat}`,
            outFields: "Match_addr,PlaceName,Place_addr",
            maxLocations: "1"
          });
          const arcResp = await fetch(
            `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?${arcgisParams.toString()}`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (arcResp.ok) {
            const arcText = await readStreamTextBounded(arcResp, MAX_UPSTREAM_JSON_BYTES);
            const arc = JSON.parse(arcText) as {
              candidates?: Array<{
                score?: number;
                address?: string;
                location?: { x?: number; y?: number };
                attributes?: { PlaceName?: string; Place_addr?: string; Match_addr?: string };
              }>;
            };
            const cand = arc.candidates?.[0];
            const lat = cand?.location?.y;
            const lng = cand?.location?.x;
            if (
              typeof lat === "number" &&
              typeof lng === "number" &&
              (cand?.score ?? 0) >= 82 &&
              inCityBounds(inferredCity, lat, lng)
            ) {
              const attrs = cand?.attributes || {};
              cachedGeo = {
                city: inferredCity,
                name: String(attrs.PlaceName || effectiveNote || "Discovered Spot").slice(0, 120),
                address: String(attrs.Place_addr || attrs.Match_addr || cand?.address || cfg.defaultAddress).slice(0, 160),
                lat,
                lng
              };
            }
          }
        } catch {
          // Non-fatal ArcGIS fallback to Photon
        }

        if (!cachedGeo) {
          try {
            const q = `${effectiveNote} ${cfg.name} Australia`;
            const geoResp = await fetch(
              `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${cfg.center.lat}&lon=${cfg.center.lng}&limit=1`,
              { signal: AbortSignal.timeout(5000) }
            );
            if (geoResp.ok) {
              const geoText = await readStreamTextBounded(
                geoResp,
                MAX_UPSTREAM_JSON_BYTES
              );
              const geo = JSON.parse(geoText) as {
                features?: Array<{
                  geometry: { coordinates: [number, number] };
                  properties: {
                    name?: string;
                    street?: string;
                    suburb?: string;
                    city?: string;
                  };
                }>;
              };
              const feat = geo.features?.[0];
              const coords = feat?.geometry?.coordinates;
              if (
                coords &&
                inCityBounds(inferredCity, coords[1], coords[0])
              ) {
                const p = feat.properties || {};
                cachedGeo = {
                  city: inferredCity,
                  name: String(p.name || effectiveNote || "Discovered Spot").slice(0, 120),
                  address: [p.street, p.suburb || p.city || cfg.defaultAddress]
                    .filter(Boolean)
                    .join(", ")
                    .slice(0, 160),
                  lat: coords[1],
                  lng: coords[0]
                };
              }
            }
          } catch {
            // Non-fatal geocoder fallback
          }
        }
        setBoundedCache(photonCache, geoKey, cachedGeo);
      }
      if (cachedGeo) {
        result.geocodedCandidate = cachedGeo;
      }
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Unable to parse social link right now." },
      { status: 400 }
    );
  }
}
