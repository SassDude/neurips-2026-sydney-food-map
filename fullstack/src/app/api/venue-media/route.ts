import { NextResponse } from "next/server";
import { CITY_CONFIGS, normalizeCitySlug, type CitySlug } from "@/lib/cities";
import { isRelevantVenueVideoTitle } from "@/lib/media-relevance";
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
  isSafeEmbedUrl,
  parseSupportedSocialPost,
  sanitizeTikTokThumbnailUrl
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
const inflightLookups = new Map<
  string,
  Promise<{ payload: DiscoveryPayload; transientError: boolean }>
>();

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

function extractYouTubeCandidatesFromHtml(html: string): {
  shortIds: string[];
  standardIds: string[];
} {
  const shortIds: string[] = [];
  const shortSet = new Set<string>();
  const addShort = (id: string) => {
    if (!shortSet.has(id)) {
      shortSet.add(id);
      shortIds.push(id);
    }
  };

  for (const re of [
    /\/shorts\/([A-Za-z0-9_-]{11})/g,
    /"reelWatchEndpoint":\{"videoId":"([A-Za-z0-9_-]{11})"/g
  ]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      addShort(m[1]);
      if (shortIds.length >= 8) break;
    }
  }

  const standardIds: string[] = [];
  const vidRe = /"videoId":"([A-Za-z0-9_-]{11})"/g;
  let vm: RegExpExecArray | null;
  while ((vm = vidRe.exec(html)) !== null) {
    const id = vm[1];
    if (!shortSet.has(id) && !standardIds.includes(id)) {
      standardIds.push(id);
      if (standardIds.length >= 6) break;
    }
  }

  return { shortIds, standardIds };
}

async function searchYouTubeHtml(
  query: string
): Promise<{ html: string; status: number }> {
  try {
    const resp = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "en-AU,en;q=0.9"
        },
        redirect: "error",
        signal: AbortSignal.timeout(6500)
      }
    );
    if (!resp.ok) return { html: "", status: resp.status };
    const html = await readStreamTextBounded(resp, MAX_SEARCH_HTML_BYTES);
    return { html, status: resp.status };
  } catch {
    return { html: "", status: 0 };
  }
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
  const cleanName =
    canonicalName.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim() ||
    canonicalName;
  const firstNeighborhood = neighborhood.split("/")[0].trim() || cityName;
  const shortsQuery = `${cleanName} ${firstNeighborhood} ${cityName} shorts`;
  const reviewQuery = `${cleanName} ${firstNeighborhood} ${cityName} food review`;

  const [shortsOut, reviewOut] = await Promise.all([
    searchYouTubeHtml(shortsQuery),
    searchYouTubeHtml(reviewQuery)
  ]);

  if (!shortsOut.html && !reviewOut.html) {
    if (shortsOut.status === 429 || reviewOut.status === 429) {
      return { videos: [], status: "http_429" };
    }
    const errStatus = reviewOut.status || shortsOut.status;
    return { videos: [], status: errStatus > 0 ? `http_${errStatus}` : "error" };
  }

  const shortsParsed = extractYouTubeCandidatesFromHtml(shortsOut.html);
  const reviewParsed = extractYouTubeCandidatesFromHtml(reviewOut.html);

  const candidates: Array<{ videoId: string; isShort: boolean }> = [];
  const seenIds = new Set<string>();
  const addCandidate = (videoId: string, isShort: boolean) => {
    if (seenIds.has(videoId)) return;
    seenIds.add(videoId);
    candidates.push({ videoId, isShort });
  };

  for (const id of [...shortsParsed.shortIds, ...reviewParsed.shortIds].slice(0, 4)) {
    addCandidate(id, true);
  }
  for (const id of [...reviewParsed.standardIds, ...shortsParsed.standardIds].slice(0, 4)) {
    addCandidate(id, false);
  }

  const videos: VenueYouTubeVideo[] = [];
  const seenTitles = new Set<string>();
  let sawOembed429 = false;
  let sawOembedError = false;

  for (const cand of candidates) {
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    try {
      const targetUrl = cand.isShort
        ? `https://www.youtube.com/shorts/${cand.videoId}`
        : `https://www.youtube.com/watch?v=${cand.videoId}`;
      const oResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`,
        {
          redirect: "error",
          signal: AbortSignal.timeout(Math.min(4000, remaining))
        }
      );
      if (!oResp.ok) {
        if (oResp.status === 429) sawOembed429 = true;
        else if (oResp.status >= 500) sawOembedError = true;
        continue;
      }
      const oText = await readStreamTextBounded(oResp, MAX_OEMBED_BYTES);
      const meta = JSON.parse(oText) as {
        title?: string;
        author_name?: string;
        width?: number;
        height?: number;
      };
      const title = (meta.title || "").trim();
      const low = title.toLowerCase();
      if (!title || seenTitles.has(low)) continue;
      if (
        isRelevantVenueVideoTitle(title, canonicalName, neighborhood, cityName)
      ) {
        const embedUrl = `https://www.youtube-nocookie.com/embed/${cand.videoId}`;
        if (!isSafeEmbedUrl(embedUrl)) continue;
        seenTitles.add(low);
        const finalIsShort =
          cand.isShort ||
          (Number(meta.height) > 0 &&
            Number(meta.width) > 0 &&
            Number(meta.height) > Number(meta.width)) ||
          /#shorts?\b/i.test(title);
        videos.push({
          videoId: cand.videoId,
          title: title
            .replace(/\u2014/g, " - ")
            .replace(/\u2013/g, "-")
            .slice(0, 140),
          author: (meta.author_name || "YouTube Creator").slice(0, 80),
          url: finalIsShort
            ? `https://www.youtube.com/shorts/${cand.videoId}`
            : `https://www.youtube.com/watch?v=${cand.videoId}`,
          embedUrl,
          thumbnailUrl: `https://i.ytimg.com/vi/${cand.videoId}/hqdefault.jpg`,
          ...(finalIsShort ? { isShort: true } : {})
        });
        if (videos.length >= 3) break;
      }
    } catch {
      sawOembedError = true;
      continue;
    }
  }

  return {
    videos,
    status:
      videos.length > 0
        ? "found"
        : sawOembed429
          ? "http_429"
          : sawOembedError
            ? "error"
            : "no_matches"
  };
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
      if (!oResp.ok) {
        if (oResp.status === 429 || oResp.status >= 500) {
          sawError = true;
        }
        continue;
      }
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
      const thumb = sanitizeTikTokThumbnailUrl(oembed.thumbnail_url);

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
      sawError = true;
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
        const payload: DiscoveryPayload = {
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
        const transientError =
          payload.discoveryStatus.youtube === "http_429" ||
          payload.discoveryStatus.youtube === "error" ||
          payload.discoveryStatus.youtube.startsWith("http_") ||
          payload.discoveryStatus.tiktok === "provider_error" ||
          payload.discoveryStatus.instagram === "provider_error";

        if (mediaCache.has(cacheKey)) {
          mediaCache.delete(cacheKey);
        } else if (mediaCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = mediaCache.keys().next().value;
          if (oldest) mediaCache.delete(oldest);
        }
        mediaCache.set(cacheKey, {
          payload,
          transientError,
          expiresAt: Date.now() + (transientError ? ERROR_CACHE_TTL_MS : CACHE_TTL_MS)
        });
        return { payload, transientError };
      })().finally(() => {
        inflightLookups.delete(cacheKey);
      });
      inflightLookups.set(cacheKey, pending);
    }

    const { payload, transientError } = await pending;
    return buildJsonResponse(payload, transientError);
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
