import { NextResponse } from "next/server";
import { CITY_CONFIGS, normalizeCitySlug, type CitySlug } from "@/lib/cities";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readStreamTextBounded } from "@/lib/ssrf";
import { loadAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";

export interface AutoPulledVideo {
  videoId: string;
  title: string;
  author: string;
  url: string;
  embedUrl: string;
  thumbnailUrl: string;
  isShort?: boolean;
}

const CACHE_TTL_MS = 60 * 60_000;
const MAX_CACHE_ENTRIES = 150;
const MAX_SEARCH_HTML_BYTES = 2_000_000;
const MAX_OEMBED_BYTES = 128_000;

const mediaCache = new Map<string, { videos: AutoPulledVideo[]; expiresAt: number }>();
const inflightLookups = new Map<string, Promise<AutoPulledVideo[]>>();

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

async function searchYouTubeHtml(query: string): Promise<string> {
  const resp = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-AU,en;q=0.9"
      },
      signal: AbortSignal.timeout(6500)
    }
  );
  if (!resp.ok) return "";
  return await readStreamTextBounded(resp, MAX_SEARCH_HTML_BYTES);
}

async function fetchYouTubeVideosForVenue(
  canonicalName: string,
  neighborhood: string,
  city: CitySlug
): Promise<AutoPulledVideo[]> {
  const deadline = Date.now() + 12_000;
  const cityName = CITY_CONFIGS[city].name;
  const cleanName =
    canonicalName.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim() ||
    canonicalName;
  const firstNeighborhood = neighborhood.split("/")[0].trim() || cityName;
  const shortsQuery = `${cleanName} ${firstNeighborhood} ${cityName} shorts`;
  const reviewQuery = `${cleanName} ${firstNeighborhood} ${cityName} food review`;

  const [shortsRes, reviewRes] = await Promise.allSettled([
    searchYouTubeHtml(shortsQuery),
    searchYouTubeHtml(reviewQuery)
  ]);

  const shortsParsed = extractYouTubeCandidatesFromHtml(
    shortsRes.status === "fulfilled" ? shortsRes.value : ""
  );
  const reviewParsed = extractYouTubeCandidatesFromHtml(
    reviewRes.status === "fulfilled" ? reviewRes.value : ""
  );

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

  const stop = new Set([
    "the",
    "and",
    "bar",
    "grill",
    "sydney",
    "melbourne",
    "haymarket",
    "surry",
    "hills",
    "darling",
    "fitzroy",
    "collingwood",
    "carlton",
    "richmond",
    "south",
    "yarra",
    "footscray",
    "brunswick",
    "cbd",
    "north",
    "prahran",
    "windsor",
    "kilda",
    "restaurant",
    "eatery",
    "cafe",
    "coffee",
    "bakery",
    "wine",
    "deli"
  ]);
  const rawTokens = cleanName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  const tokens = rawTokens.filter((t) => !stop.has(t));
  const matchTokens = tokens.length > 0 ? tokens : rawTokens;

  const videos: AutoPulledVideo[] = [];
  const seenTitles = new Set<string>();
  for (const cand of candidates) {
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    try {
      const targetUrl = cand.isShort
        ? `https://www.youtube.com/shorts/${cand.videoId}`
        : `https://www.youtube.com/watch?v=${cand.videoId}`;
      const oResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`,
        { signal: AbortSignal.timeout(Math.min(4000, remaining)) }
      );
      if (!oResp.ok) continue;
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
      if (matchTokens.some((tok) => low.includes(tok))) {
        seenTitles.add(low);
        const finalIsShort =
          cand.isShort ||
          (Number(meta.height) > 0 &&
            Number(meta.width) > 0 &&
            Number(meta.height) > Number(meta.width)) ||
          /#shorts?\b/i.test(title);
        videos.push({
          videoId: cand.videoId,
          title: title.replace(/\u2014/g, " - ").replace(/\u2013/g, "-").slice(0, 140),
          author: (meta.author_name || "YouTube Creator").slice(0, 80),
          url: finalIsShort
            ? `https://www.youtube.com/shorts/${cand.videoId}`
            : `https://www.youtube.com/watch?v=${cand.videoId}`,
          embedUrl: `https://www.youtube-nocookie.com/embed/${cand.videoId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${cand.videoId}/hqdefault.jpg`,
          ...(finalIsShort ? { isShort: true } : {})
        });
        if (videos.length >= 3) break;
      }
    } catch {
      continue;
    }
  }
  return videos;
}

/**
 * Auto-pulls verified playable food review videos for curated atlas venues only.
 */
export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`venue-media:${clientIp}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { videos: [] },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const city = normalizeCitySlug(searchParams.get("city"));
  const venue = matchAtlasVenue(
    city,
    searchParams.get("venueId") || "",
    searchParams.get("name") || ""
  );

  if (!venue) {
    return NextResponse.json({ videos: [] });
  }

  const cacheKey = `${city}:${venue.id}`;
  const cached = mediaCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return NextResponse.json(
      { videos: cached.videos },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200"
        }
      }
    );
  }

  try {
    let pending = inflightLookups.get(cacheKey);
    if (!pending) {
      pending = fetchYouTubeVideosForVenue(
        venue.name,
        venue.neighborhood,
        city
      ).finally(() => {
        inflightLookups.delete(cacheKey);
      });
      inflightLookups.set(cacheKey, pending);
    }

    const videos = await pending;
    if (mediaCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = mediaCache.keys().next().value;
      if (oldest) mediaCache.delete(oldest);
    }
    mediaCache.set(cacheKey, { videos, expiresAt: Date.now() + CACHE_TTL_MS });

    return NextResponse.json(
      { videos },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200"
        }
      }
    );
  } catch {
    return NextResponse.json({ videos: [] });
  }
}
