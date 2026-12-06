import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded, readStreamTextBounded } from "@/lib/ssrf";
import {
  isAllowedTikTokThumbnailUrl,
  parseSupportedSocialPost,
  type SocialPlatform
} from "@/lib/url-safety";
import { loadAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";

const BodySchema = z.object({
  url: z.string().trim().min(8).max(600),
  note: z.string().max(400).optional()
});

interface ParsedSocialResult {
  platform: SocialPlatform;
  sourceUrl: string;
  videoId?: string;
  youtubeVideoId?: string;
  isShort?: boolean;
  reelShortcode?: string;
  embedUrl?: string;
  authorName?: string;
  caption?: string;
  thumbnailUrl?: string;
  matchedVenueId?: string;
  matchedVenueName?: string;
  geocodedCandidate?: {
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
    thumbnailUrl?: string;
    videoId?: string;
  }>
>();

const youtubeOembedCache = new Map<
  string,
  CacheEntry<{
    caption?: string;
    authorName?: string;
    isShort?: boolean;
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

function sanitizeTikTokHandle(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^@+/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(cleaned) ? cleaned : undefined;
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`parse-social:${clientIp}`, 20, 60_000);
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
        { error: "Please paste a valid TikTok, Instagram, YouTube Shorts, or X URL." },
        { status: 400 }
      );
    }

    const post = parseSupportedSocialPost(parsed.data.url);
    if (!post) {
      return NextResponse.json(
        {
          error:
            "Please paste a valid https:// post URL from TikTok, Instagram, YouTube Shorts, or X."
        },
        { status: 400 }
      );
    }

    const note = parsed.data.note?.trim();
    const result: ParsedSocialResult = {
      platform: post.platform,
      sourceUrl: ""
    };

    if (post.platform === "tiktok") {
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
      const handleSeg =
        sanitizeTikTokHandle(post.username) ? `@${sanitizeTikTokHandle(post.username)}` : "@tiktok";
      result.videoId = vid;
      result.sourceUrl = `https://www.tiktok.com/${handleSeg}/video/${vid}`;
      result.embedUrl = `https://www.tiktok.com/embed/v2/${vid}`;
      result.caption = ttMeta?.caption || note || "";
      result.authorName = ttMeta?.authorName;
      result.thumbnailUrl = ttMeta?.thumbnailUrl;
    } else if (post.platform === "instagram") {
      result.reelShortcode = post.shortcode;
      result.sourceUrl = post.sourceUrl;
      result.embedUrl = post.embedUrl;
      result.caption = note || "";
    } else if (post.platform === "youtube") {
      let ytMeta = getBoundedCache(youtubeOembedCache, post.oembedTargetUrl);
      if (!ytMeta) {
        try {
          const oResp = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(post.oembedTargetUrl)}&format=json`,
            { signal: AbortSignal.timeout(6000) }
          );
          if (oResp.ok) {
            const oText = await readStreamTextBounded(oResp, 128_000);
            const meta = JSON.parse(oText) as {
              title?: string;
              author_name?: string;
              width?: number;
              height?: number;
            };
            const title = typeof meta.title === "string" ? meta.title.slice(0, 300) : undefined;
            const portrait =
              Number(meta.height) > 0 &&
              Number(meta.width) > 0 &&
              Number(meta.height) > Number(meta.width);
            ytMeta = {
              caption: title,
              authorName:
                typeof meta.author_name === "string"
                  ? meta.author_name.slice(0, 80)
                  : undefined,
              isShort: Boolean(post.isShort || portrait || (title && /#shorts?\b/i.test(title)))
            };
            setBoundedCache(youtubeOembedCache, post.oembedTargetUrl, ytMeta);
          }
        } catch {
          // Non-fatal YouTube oEmbed lookup fallback
        }
      }
      const resolvedCaption = ytMeta?.caption || note || "";
      const finalIsShort = Boolean(
        post.isShort || ytMeta?.isShort || /#shorts?\b/i.test(resolvedCaption)
      );
      result.youtubeVideoId = post.videoId;
      result.isShort = finalIsShort;
      result.sourceUrl = finalIsShort
        ? `https://www.youtube.com/shorts/${post.videoId}`
        : post.sourceUrl;
      result.embedUrl = post.embedUrl;
      result.thumbnailUrl = post.thumbnailUrl;
      result.authorName = ytMeta?.authorName;
      result.caption = resolvedCaption;
    } else {
      result.sourceUrl = post.sourceUrl;
      result.caption = note || "";
    }

    const haystack = `${result.caption || ""} ${note || ""} ${result.sourceUrl}`.toLowerCase();
    const { venues } = loadAtlasData();
    const matched = venues.find((v) => {
      if (v.tier === "hq" || v.tier === "precinct") return false;
      const baseName = v.name
        .replace(/\s*\([^)]*\)\s*/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      const nameHit =
        haystack.includes(v.name.toLowerCase()) ||
        (baseName.length >= 4 && haystack.includes(baseName));
      const igHit =
        v.instagram_handle &&
        haystack.includes(v.instagram_handle.replace(/^@/, "").toLowerCase());
      return nameHit || Boolean(igHit);
    });

    if (matched) {
      result.matchedVenueId = matched.id;
      result.matchedVenueName = matched.name;
    } else if (note && note.length >= 3) {
      const geoKey = note.toLowerCase();
      let cachedGeo = getBoundedCache(photonCache, geoKey);
      if (cachedGeo === undefined) {
        cachedGeo = null;
        try {
          const q = `${note} Sydney NSW Australia`;
          const geoResp = await fetch(
            `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=-33.8752&lon=151.1997&limit=1`,
            { signal: AbortSignal.timeout(6000) }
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
              Number.isFinite(coords[0]) &&
              Number.isFinite(coords[1]) &&
              coords[1] >= -34.15 &&
              coords[1] <= -33.65 &&
              coords[0] >= 150.85 &&
              coords[0] <= 151.35
            ) {
              const p = feat.properties || {};
              cachedGeo = {
                name: String(p.name || note).slice(0, 120),
                address: [p.street, p.suburb || p.city || "Sydney NSW"]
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
