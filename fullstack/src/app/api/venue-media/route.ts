import { NextResponse } from "next/server";
import { CITY_CONFIGS, normalizeCitySlug, type CitySlug } from "@/lib/cities";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readStreamTextBounded } from "@/lib/ssrf";
import type {
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import {
  buildTikTokEmbedUrl,
  buildVenueMatchTokens,
  isAllowedTikTokThumbnailUrl,
  isSafeEmbedUrl,
  parseSupportedSocialPost
} from "@/lib/url-safety";
import { loadAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";

export type AutoPulledVideo = VenueYouTubeVideo;

export interface DiscoveryPayload {
  youtube: VenueYouTubeVideo[];
  tiktoks: VenueTikTokVideo[];
  instagramReels: VenueInstagramReel[];
  discoveryStatus: {
    youtube: string;
    tiktok: string;
    instagram: string;
    provider: string;
  };
}

const CACHE_TTL_MS = 6 * 60 * 60_000;
const ERROR_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 600;
const MAX_SEARCH_HTML_BYTES = 2_000_000;
const MAX_OEMBED_BYTES = 128_000;
const MAX_SEARCH_JSON_BYTES = 256_000;

const mediaCache = new Map<
  string,
  { payload: DiscoveryPayload; expiresAt: number; transientError: boolean }
>();
const inflightLookups = new Map<string, Promise<DiscoveryPayload>>();

type SearchProvider = "serper" | "brave" | "youtube_only";

function getConfiguredSearchProvider(): {
  provider: SearchProvider;
  apiKey: string;
} {
  const serperKey = process.env.SERPER_API_KEY?.trim() || "";
  if (serperKey) return { provider: "serper", apiKey: serperKey };
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim() || "";
  if (braveKey) return { provider: "brave", apiKey: braveKey };
  return { provider: "youtube_only", apiKey: "" };
}

function normalizeVenueLookup(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

function matchAtlasVenue(city: CitySlug, venueIdParam: string, nameParam: string) {
  const { venues } = loadAtlasData(city);
  const cleanId = venueIdParam.trim();
  if (cleanId) {
    const byId = venues.find(
      (v) => v.id === cleanId && v.tier !== "hq" && v.tier !== "precinct"
    );
    if (byId) return byId;
  }
  const normName = normalizeVenueLookup(nameParam);
  if (!normName || normName.length < 2 || normName.length > 80) return undefined;
  return venues.find(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      (normalizeVenueLookup(v.name) === normName ||
        normalizeVenueLookup(v.canonical_name) === normName)
  );
}

interface SearchHit {
  url: string;
  title?: string;
  snippet?: string;
}

async function searchWebHits(
  query: string,
  provider: SearchProvider,
  apiKey: string,
  deadlineMs: number
): Promise<{ hits: SearchHit[]; error: boolean }> {
  const remaining = deadlineMs - Date.now();
  if (remaining <= 400 || provider === "youtube_only" || !apiKey) {
    return { hits: [], error: false };
  }

  if (provider === "serper") {
    try {
      const resp = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "X-API-KEY": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ q: query, num: 6, gl: "au", hl: "en" }),
        redirect: "error",
        signal: AbortSignal.timeout(Math.min(5000, remaining))
      });
      if (!resp.ok) return { hits: [], error: true };
      const text = await readStreamTextBounded(resp, MAX_SEARCH_JSON_BYTES);
      const data = JSON.parse(text) as {
        organic?: Array<{ link?: string; title?: string; snippet?: string }>;
      };
      const hits: SearchHit[] = [];
      for (const item of data.organic ?? []) {
        if (typeof item.link === "string") {
          hits.push({
            url: item.link,
            title: typeof item.title === "string" ? item.title : undefined,
            snippet: typeof item.snippet === "string" ? item.snippet : undefined
          });
        }
      }
      return { hits, error: false };
    } catch {
      return { hits: [], error: true };
    }
  }

  if (provider === "brave") {
    try {
      const qs = new URLSearchParams({ q: query, count: "6", country: "au" });
      const resp = await fetch(
        `https://api.search.brave.com/res/v1/web/search?${qs.toString()}`,
        {
          headers: {
            "X-Subscription-Token": apiKey,
            Accept: "application/json"
          },
          redirect: "error",
          signal: AbortSignal.timeout(Math.min(5000, remaining))
        }
      );
      if (!resp.ok) return { hits: [], error: true };
      const text = await readStreamTextBounded(resp, MAX_SEARCH_JSON_BYTES);
      const data = JSON.parse(text) as {
        web?: {
          results?: Array<{ url?: string; title?: string; description?: string }>;
        };
      };
      const hits: SearchHit[] = [];
      for (const item of data.web?.results ?? []) {
        if (typeof item.url === "string") {
          hits.push({
            url: item.url,
            title: typeof item.title === "string" ? item.title : undefined,
            snippet:
              typeof item.description === "string" ? item.description : undefined
          });
        }
      }
      return { hits, error: false };
    } catch {
      return { hits: [], error: true };
    }
  }

  return { hits: [], error: false };
}

async function fetchYouTubeVideosForVenue(
  canonicalName: string,
  neighborhood: string,
  city: CitySlug
): Promise<{ videos: VenueYouTubeVideo[]; status: string }> {
  const deadline = Date.now() + 10_000;
  const cityName = CITY_CONFIGS[city].name;
  const cleanName = canonicalName.replace(/\(.*?\)/g, "").trim() || canonicalName;
  const query = `${cleanName} ${neighborhood} ${cityName} food review`;
  try {
    const resp = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        },
        redirect: "error",
        signal: AbortSignal.timeout(6500)
      }
    );
    if (resp.status === 429) return { videos: [], status: "http_429" };
    if (!resp.ok) return { videos: [], status: `http_${resp.status}` };

    const html = await readStreamTextBounded(resp, MAX_SEARCH_HTML_BYTES);
    const candidates: string[] = [];
    const regex = /"videoId":"([A-Za-z0-9_-]{11})"/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      if (!candidates.includes(m[1])) candidates.push(m[1]);
      if (candidates.length >= 5) break;
    }

    const matchTokens = buildVenueMatchTokens(canonicalName);
    const videos: VenueYouTubeVideo[] = [];

    for (const vid of candidates) {
      const remaining = deadline - Date.now();
      if (remaining <= 500) break;
      try {
        const oResp = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`,
          {
            redirect: "error",
            signal: AbortSignal.timeout(Math.min(3500, remaining))
          }
        );
        if (!oResp.ok) continue;
        const oText = await readStreamTextBounded(oResp, MAX_OEMBED_BYTES);
        const meta = JSON.parse(oText) as {
          title?: string;
          author_name?: string;
        };
        const title = (meta.title || "").trim();
        const low = title.toLowerCase();
        if (matchTokens.some((tok) => low.includes(tok))) {
          const embedUrl = `https://www.youtube-nocookie.com/embed/${vid}`;
          if (!isSafeEmbedUrl(embedUrl)) continue;
          videos.push({
            videoId: vid,
            title: title
              .replace(/\u2014/g, " - ")
              .replace(/\u2013/g, "-")
              .slice(0, 140),
            author: (meta.author_name || "YouTube Creator").slice(0, 80),
            url: `https://www.youtube.com/watch?v=${vid}`,
            embedUrl,
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`
          });
          if (videos.length >= 2) break;
        }
      } catch {
        continue;
      }
    }

    return {
      videos,
      status: videos.length > 0 ? "found" : "no_matches"
    };
  } catch {
    return { videos: [], status: "error" };
  }
}

async function fetchTikTokVideosForVenue(
  canonicalName: string,
  neighborhood: string,
  city: CitySlug,
  provider: SearchProvider,
  apiKey: string
): Promise<{ tiktoks: VenueTikTokVideo[]; status: string }> {
  if (provider === "youtube_only" || !apiKey) {
    return { tiktoks: [], status: "no_search_key" };
  }

  const deadline = Date.now() + 10_000;
  const cityName = CITY_CONFIGS[city].name;
  const cleanName = canonicalName.replace(/\(.*?\)/g, "").trim() || canonicalName;
  const matchTokens = buildVenueMatchTokens(canonicalName);

  const primary = await searchWebHits(
    `site:tiktok.com "${cleanName}" "${cityName}"`,
    provider,
    apiKey,
    deadline
  );
  let sawError = primary.error;
  let hits = primary.hits;
  if (hits.length === 0 && Date.now() + 1200 < deadline) {
    const secondary = await searchWebHits(
      `"${cleanName}" ${neighborhood} ${cityName} tiktok`,
      provider,
      apiKey,
      deadline
    );
    sawError = sawError || secondary.error;
    hits = secondary.hits;
  }

  const seenIds = new Set<string>();
  const tiktoks: VenueTikTokVideo[] = [];

  for (const hit of hits) {
    const remaining = deadline - Date.now();
    if (remaining <= 400) break;
    const post = parseSupportedSocialPost(hit.url);
    if (!post || post.platform !== "tiktok" || post.isShortLink || !post.videoId) {
      continue;
    }
    const vid = post.videoId;
    if (seenIds.has(vid)) continue;
    seenIds.add(vid);

    try {
      const oResp = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(post.oembedTargetUrl)}`,
        {
          headers: { "User-Agent": "SydneyTableBot/1.0" },
          redirect: "error",
          signal: AbortSignal.timeout(Math.min(3500, remaining))
        }
      );
      if (!oResp.ok) continue;
      const oText = await readStreamTextBounded(oResp, MAX_OEMBED_BYTES);
      const oembed = JSON.parse(oText) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      const caption =
        typeof oembed.title === "string" ? oembed.title.trim().slice(0, 240) : "";
      const author =
        typeof oembed.author_name === "string"
          ? oembed.author_name.trim().slice(0, 80)
          : "TikTok Creator";
      const hay = `${caption} ${author} ${hit.title || ""}`.toLowerCase();
      if (matchTokens.length > 0 && !matchTokens.some((tok) => hay.includes(tok))) {
        continue;
      }

      const embedUrl = buildTikTokEmbedUrl(vid);
      if (!isSafeEmbedUrl(embedUrl)) continue;
      const thumb = isAllowedTikTokThumbnailUrl(oembed.thumbnail_url)
        ? oembed.thumbnail_url
        : undefined;

      tiktoks.push({
        videoId: vid,
        url: post.sourceUrl || post.oembedTargetUrl,
        embedUrl,
        author: author || "TikTok Creator",
        caption: caption || `${canonicalName} on TikTok`,
        thumbnailUrl: thumb
      });
      if (tiktoks.length >= 2) break;
    } catch {
      continue;
    }
  }

  return {
    tiktoks,
    status: tiktoks.length > 0 ? "found" : sawError ? "provider_error" : "no_matches"
  };
}

async function fetchInstagramMediaForVenue(
  canonicalName: string,
  neighborhood: string,
  city: CitySlug,
  provider: SearchProvider,
  apiKey: string
): Promise<{ instagramReels: VenueInstagramReel[]; status: string }> {
  if (provider === "youtube_only" || !apiKey) {
    return { instagramReels: [], status: "no_search_key" };
  }

  const deadline = Date.now() + 8_000;
  const cityName = CITY_CONFIGS[city].name;
  const cleanName = canonicalName.replace(/\(.*?\)/g, "").trim() || canonicalName;
  const matchTokens = buildVenueMatchTokens(canonicalName);

  const searchRes = await searchWebHits(
    `(site:instagram.com/reel OR site:instagram.com/p) "${cleanName}" ${neighborhood} ${cityName}`,
    provider,
    apiKey,
    deadline
  );

  const seenCodes = new Set<string>();
  const instagramReels: VenueInstagramReel[] = [];

  for (const hit of searchRes.hits) {
    const post = parseSupportedSocialPost(hit.url);
    if (!post || post.platform !== "instagram" || post.isShortLink) continue;
    if (seenCodes.has(post.shortcode)) continue;
    if (!isSafeEmbedUrl(post.embedUrl)) continue;

    const hay = `${hit.title || ""} ${hit.snippet || ""}`.toLowerCase();
    if (
      hay.trim() &&
      matchTokens.length > 0 &&
      !matchTokens.some((tok) => hay.includes(tok))
    ) {
      continue;
    }

    seenCodes.add(post.shortcode);
    const kind = post.kind === "post" ? "post" : "reel";
    instagramReels.push({
      shortcode: post.shortcode,
      kind,
      url: post.sourceUrl,
      embedUrl: post.embedUrl,
      author: kind === "post" ? "Instagram Post" : "Instagram Reel",
      caption: (hit.title || `${canonicalName} on Instagram`).slice(0, 200)
    });
    if (instagramReels.length >= 2) break;
  }

  return {
    instagramReels,
    status:
      instagramReels.length > 0
        ? "found"
        : searchRes.error
          ? "provider_error"
          : "no_matches"
  };
}

function buildJsonResponse(payload: DiscoveryPayload, transientError: boolean) {
  return NextResponse.json(
    {
      videos: payload.youtube,
      youtube: payload.youtube,
      tiktoks: payload.tiktoks,
      instagramReels: payload.instagramReels,
      discoveryStatus: payload.discoveryStatus
    },
    {
      headers: {
        "Cache-Control": transientError
          ? "no-store"
          : "public, s-maxage=21600, stale-while-revalidate=86400"
      }
    }
  );
}

/**
 * Auto-pulls verified playable food review videos (YouTube + optional TikTok/IG discovery)
 * for curated atlas venues only.
 */
export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`venue-media:${clientIp}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        videos: [],
        youtube: [],
        tiktoks: [],
        instagramReels: [],
        discoveryStatus: {
          youtube: "rate_limited",
          tiktok: "rate_limited",
          instagram: "rate_limited",
          provider: "rate_limited"
        }
      },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const city = normalizeCitySlug(searchParams.get("city"));
  const skipYoutube = searchParams.get("skipYoutube") === "1";
  const venue = matchAtlasVenue(
    city,
    searchParams.get("venueId") || "",
    searchParams.get("name") || ""
  );

  const { provider, apiKey } = getConfiguredSearchProvider();
  const keyStatus = apiKey ? "ready" : "no_search_key";

  if (!venue) {
    return NextResponse.json({
      videos: [],
      youtube: [],
      tiktoks: [],
      instagramReels: [],
      discoveryStatus: {
        youtube: "unmatched_venue",
        tiktok: keyStatus,
        instagram: keyStatus,
        provider
      }
    });
  }

  const cacheKey = `${city}:${venue.id}:${skipYoutube ? "no_yt" : "all"}`;
  const now = Date.now();
  const cached = mediaCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    // True LRU: refresh entry recency on cache hit
    mediaCache.delete(cacheKey);
    mediaCache.set(cacheKey, cached);
    return buildJsonResponse(cached.payload, cached.transientError);
  }
  if (cached) {
    mediaCache.delete(cacheKey);
  }

  try {
    let pending = inflightLookups.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const [ytRes, ttRes, igRes] = await Promise.all([
          skipYoutube
            ? Promise.resolve({
                videos: [] as VenueYouTubeVideo[],
                status: "skipped"
              })
            : fetchYouTubeVideosForVenue(venue.name, venue.neighborhood, city),
          fetchTikTokVideosForVenue(
            venue.name,
            venue.neighborhood,
            city,
            provider,
            apiKey
          ),
          fetchInstagramMediaForVenue(
            venue.name,
            venue.neighborhood,
            city,
            provider,
            apiKey
          )
        ]);
        return {
          youtube: ytRes.videos,
          tiktoks: ttRes.tiktoks,
          instagramReels: igRes.instagramReels,
          discoveryStatus: {
            youtube: ytRes.status,
            tiktok: ttRes.status,
            instagram: igRes.status,
            provider
          }
        };
      })().finally(() => {
        inflightLookups.delete(cacheKey);
      });
      inflightLookups.set(cacheKey, pending);
    }

    const payload = await pending;
    const isTransientErr =
      payload.discoveryStatus.youtube === "http_429" ||
      payload.discoveryStatus.youtube === "error" ||
      payload.discoveryStatus.youtube.startsWith("http_") ||
      payload.discoveryStatus.tiktok === "provider_error" ||
      payload.discoveryStatus.instagram === "provider_error";

    if (mediaCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = mediaCache.keys().next().value;
      if (oldest) mediaCache.delete(oldest);
    }
    mediaCache.set(cacheKey, {
      payload,
      transientError: isTransientErr,
      expiresAt: Date.now() + (isTransientErr ? ERROR_CACHE_TTL_MS : CACHE_TTL_MS)
    });

    return buildJsonResponse(payload, isTransientErr);
  } catch {
    return NextResponse.json(
      {
        videos: [],
        youtube: [],
        tiktoks: [],
        instagramReels: [],
        discoveryStatus: {
          youtube: "error",
          tiktok: keyStatus,
          instagram: keyStatus,
          provider
        }
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
