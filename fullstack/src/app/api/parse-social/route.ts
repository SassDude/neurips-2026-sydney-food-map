import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import {
  readRequestTextBounded,
  readStreamTextBounded,
  resolvePublicRedirectLocation
} from "@/lib/ssrf";
import {
  isAllowedGoogleMapsRedirectHost,
  isAllowedInstagramRedirectHost,
  isAllowedTikTokRedirectHost,
  isAllowedTikTokThumbnailUrl,
  isSafeHttpUrl,
  parseSharedMapsUrl,
  parseSupportedSocialPost,
  type SocialPlatform
} from "@/lib/url-safety";
import { matchVenuesFromShare } from "@/lib/venue-match";
import { loadAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";

const BodySchema = z
  .object({
    url: z.string().trim().max(800).optional(),
    note: z.string().trim().max(500).optional(),
    title: z.string().trim().max(200).optional()
  })
  .refine(
    (d) =>
      (d.url?.length ?? 0) >= 2 ||
      (d.note?.length ?? 0) >= 2 ||
      (d.title?.length ?? 0) >= 2,
    { message: "Please provide a valid URL or Sydney venue name." }
  );

export interface ParsedSocialResult {
  platform: SocialPlatform | "maps" | "web" | "place";
  sourceUrl: string;
  videoId?: string;
  reelShortcode?: string;
  youtubeVideoId?: string;
  embedUrl?: string;
  authorName?: string;
  caption?: string;
  thumbnailUrl?: string;
  placeQuery?: string;
  matchedVenueId?: string;
  matchedVenueName?: string;
  suggestedVenues?: Array<{
    id: string;
    name: string;
    neighborhood: string;
    cuisine: string;
  }>;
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

const youtubeCache = new Map<
  string,
  CacheEntry<{
    caption?: string;
    authorName?: string;
  }>
>();

const xCache = new Map<
  string,
  CacheEntry<{
    caption?: string;
    authorName?: string;
  }>
>();

const redirectCache = new Map<string, CacheEntry<string>>();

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

function stripTagBlock(html: string, tagName: string): string {
  const lower = html.toLowerCase();
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}`;
  let out = "";
  let cursor = 0;

  while (cursor < html.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out += html.slice(cursor);
      break;
    }
    const nextChar = lower[start + openToken.length];
    if (
      nextChar !== undefined &&
      nextChar !== ">" &&
      nextChar !== "/" &&
      !/\s/.test(nextChar)
    ) {
      out += html.slice(cursor, start + openToken.length);
      cursor = start + openToken.length;
      continue;
    }
    out += html.slice(cursor, start);
    const closeStart = lower.indexOf(closeToken, start + openToken.length);
    if (closeStart === -1) {
      out += " ";
      break;
    }
    const closeEnd = lower.indexOf(">", closeStart + closeToken.length);
    if (closeEnd === -1) {
      out += " ";
      break;
    }
    out += " ";
    cursor = closeEnd + 1;
  }

  return out;
}

function stripHtmlToPlainText(rawHtml: string | undefined): string | undefined {
  if (!rawHtml) return undefined;
  const withoutBlocks = stripTagBlock(stripTagBlock(rawHtml, "script"), "style");
  const withoutTags = withoutBlocks.replace(/<[^<>]+>/g, " ");
  const decoded = withoutTags
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return decoded ? decoded.slice(0, 300) : undefined;
}

function isWithinSydneyBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -34.15 &&
    lat <= -33.65 &&
    lng >= 150.85 &&
    lng <= 151.35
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
            "Please paste a valid TikTok, Instagram, X, YouTube, or Maps link, or enter a Sydney spot name."
        },
        { status: 400 }
      );
    }

    const rawUrlInput = parsed.data.url?.trim() || "";
    const note = parsed.data.note?.trim() || "";
    const title = parsed.data.title?.trim() || "";

    if (rawUrlInput && !isSafeHttpUrl(rawUrlInput)) {
      return NextResponse.json(
        { error: "Please provide a valid http(s) URL without credentials." },
        { status: 400 }
      );
    }

    const fallbackHint = [title, note].filter(Boolean).join(" · ").slice(0, 300);
    const result: ParsedSocialResult = {
      platform: rawUrlInput ? "web" : "place",
      sourceUrl: rawUrlInput
    };

    let mapsLat: number | undefined;
    let mapsLng: number | undefined;

    const post = rawUrlInput ? parseSupportedSocialPost(rawUrlInput) : null;
    const mapsInitial = !post && rawUrlInput ? parseSharedMapsUrl(rawUrlInput) : null;

    if (post?.platform === "tiktok") {
      result.platform = "tiktok";
      let resolvedPost = post;
      if (post.isShortLink) {
        let resolvedUrl = getBoundedCache(redirectCache, post.oembedTargetUrl);
        if (!resolvedUrl) {
          try {
            resolvedUrl = await resolvePublicRedirectLocation(
              post.oembedTargetUrl,
              isAllowedTikTokRedirectHost,
              { maxHops: 3, timeoutMs: 5000 }
            );
            setBoundedCache(redirectCache, post.oembedTargetUrl, resolvedUrl);
          } catch {
            // Non-fatal short-link redirect resolution failure
          }
        }
        if (resolvedUrl) {
          const reparsed = parseSupportedSocialPost(resolvedUrl);
          if (reparsed && reparsed.platform === "tiktok" && !reparsed.isShortLink) {
            resolvedPost = reparsed;
          }
        }
      }

      const cacheKey = resolvedPost.oembedTargetUrl;
      let ttMeta = getBoundedCache(tiktokCache, cacheKey);

      if (!ttMeta) {
        try {
          const oembedResp = await fetch(
            `https://www.tiktok.com/oembed?url=${encodeURIComponent(resolvedPost.oembedTargetUrl)}`,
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
              videoId: validProductId || resolvedPost.videoId
            };
            setBoundedCache(tiktokCache, cacheKey, ttMeta);
          }
        } catch {
          // Non-fatal oEmbed lookup error; fall back to validated pathname ID
        }
      }

      const vid = ttMeta?.videoId || resolvedPost.videoId;
      if (vid && /^\d{10,24}$/.test(vid)) {
        const handleSeg = sanitizeTikTokHandle(resolvedPost.username)
          ? `@${sanitizeTikTokHandle(resolvedPost.username)}`
          : "@tiktok";
        result.videoId = vid;
        result.sourceUrl = `https://www.tiktok.com/${handleSeg}/video/${vid}`;
        result.embedUrl = `https://www.tiktok.com/embed/v2/${vid}`;
      } else if (!resolvedPost.isShortLink) {
        return NextResponse.json(
          { error: "Could not resolve a valid TikTok video post ID from that URL." },
          { status: 400 }
        );
      } else {
        result.sourceUrl = resolvedPost.oembedTargetUrl;
      }
      result.caption = ttMeta?.caption || fallbackHint;
      result.authorName = ttMeta?.authorName;
      result.thumbnailUrl = ttMeta?.thumbnailUrl;
    } else if (post?.platform === "instagram") {
      result.platform = "instagram";
      if (post.isShortLink) {
        let resolvedUrl = getBoundedCache(redirectCache, post.shareTargetUrl);
        if (!resolvedUrl) {
          try {
            resolvedUrl = await resolvePublicRedirectLocation(
              post.shareTargetUrl,
              isAllowedInstagramRedirectHost,
              { maxHops: 3, timeoutMs: 4500 }
            );
            setBoundedCache(redirectCache, post.shareTargetUrl, resolvedUrl);
          } catch {
            // Non-fatal Instagram redirect wall
          }
        }
        const reparsed = resolvedUrl ? parseSupportedSocialPost(resolvedUrl) : null;
        if (reparsed && reparsed.platform === "instagram" && !reparsed.isShortLink) {
          result.reelShortcode = reparsed.shortcode;
          result.sourceUrl = reparsed.sourceUrl;
          result.embedUrl = reparsed.embedUrl;
        } else {
          result.sourceUrl = post.shareTargetUrl;
        }
      } else {
        result.reelShortcode = post.shortcode;
        result.sourceUrl = post.sourceUrl;
        result.embedUrl = post.embedUrl;
      }
      result.caption = fallbackHint;
    } else if (post?.platform === "youtube") {
      result.platform = "youtube";
      result.youtubeVideoId = post.videoId;
      result.sourceUrl = post.sourceUrl;
      result.embedUrl = post.embedUrl;
      result.thumbnailUrl = post.thumbnailUrl;

      let ytMeta = getBoundedCache(youtubeCache, post.sourceUrl);
      if (!ytMeta) {
        try {
          const ytResp = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(post.sourceUrl)}&format=json`,
            {
              headers: { "User-Agent": "SydneyTableBot/1.0" },
              signal: AbortSignal.timeout(5000)
            }
          );
          if (ytResp.ok) {
            const ytText = await readStreamTextBounded(
              ytResp,
              MAX_UPSTREAM_JSON_BYTES
            );
            const ytJson = JSON.parse(ytText) as {
              title?: string;
              author_name?: string;
            };
            ytMeta = {
              caption:
                typeof ytJson.title === "string"
                  ? ytJson.title.slice(0, 300)
                  : undefined,
              authorName:
                typeof ytJson.author_name === "string"
                  ? ytJson.author_name.slice(0, 80)
                  : undefined
            };
            setBoundedCache(youtubeCache, post.sourceUrl, ytMeta);
          }
        } catch {
          // Non-fatal YouTube oEmbed lookup
        }
      }
      result.caption = ytMeta?.caption || fallbackHint;
      result.authorName = ytMeta?.authorName;
    } else if (post?.platform === "x") {
      result.platform = "x";
      result.sourceUrl = post.sourceUrl;
      let xMeta = getBoundedCache(xCache, post.sourceUrl);
      if (!xMeta) {
        try {
          const xResp = await fetch(
            `https://publish.twitter.com/oembed?url=${encodeURIComponent(post.sourceUrl)}&omit_script=true`,
            {
              headers: { "User-Agent": "SydneyTableBot/1.0" },
              signal: AbortSignal.timeout(4000)
            }
          );
          if (xResp.ok) {
            const xText = await readStreamTextBounded(
              xResp,
              MAX_UPSTREAM_JSON_BYTES
            );
            const xJson = JSON.parse(xText) as {
              html?: string;
              author_name?: string;
            };
            xMeta = {
              caption: stripHtmlToPlainText(xJson.html),
              authorName:
                typeof xJson.author_name === "string"
                  ? xJson.author_name.slice(0, 80)
                  : undefined
            };
            setBoundedCache(xCache, post.sourceUrl, xMeta);
          }
        } catch {
          // Non-fatal X oEmbed lookup
        }
      }
      result.caption = xMeta?.caption || fallbackHint;
      result.authorName = xMeta?.authorName || `@${post.handle}`;
    } else if (mapsInitial) {
      let finalMaps = mapsInitial;
      if (mapsInitial.isShortLink) {
        let resolvedUrl = getBoundedCache(redirectCache, mapsInitial.canonicalUrl);
        if (!resolvedUrl) {
          try {
            resolvedUrl = await resolvePublicRedirectLocation(
              mapsInitial.canonicalUrl,
              isAllowedGoogleMapsRedirectHost,
              { maxHops: 3, timeoutMs: 5000 }
            );
            setBoundedCache(redirectCache, mapsInitial.canonicalUrl, resolvedUrl);
          } catch {
            // Non-fatal Maps short link expansion failure
          }
        }
        if (resolvedUrl) {
          const reparsed = parseSharedMapsUrl(resolvedUrl);
          if (reparsed) {
            finalMaps = reparsed;
          }
        }
      }
      result.platform = "maps";
      result.sourceUrl = finalMaps.canonicalUrl;
      result.placeQuery = finalMaps.placeQuery || title || note || undefined;
      result.caption = finalMaps.placeQuery || fallbackHint;
      mapsLat = finalMaps.lat;
      mapsLng = finalMaps.lng;
    } else if (rawUrlInput) {
      result.platform = "web";
      result.sourceUrl = new URL(rawUrlInput).toString().slice(0, 800);
      result.caption = fallbackHint;
      result.placeQuery = title || note || undefined;
    } else {
      result.platform = "place";
      result.sourceUrl = "";
      result.caption = fallbackHint;
      result.placeQuery = title || note || undefined;
    }

    const { venues } = loadAtlasData();
    const combinedMatchText = [result.caption, result.placeQuery, title, note]
      .filter(Boolean)
      .join(" ");
    const matchOutcome = matchVenuesFromShare({
      venues,
      text: combinedMatchText,
      url: result.sourceUrl || rawUrlInput,
      lat: mapsLat,
      lng: mapsLng
    });

    if (matchOutcome.matchedVenue) {
      result.matchedVenueId = matchOutcome.matchedVenue.id;
      result.matchedVenueName = matchOutcome.matchedVenue.name;
    }
    if (matchOutcome.suggestions.length > 0) {
      result.suggestedVenues = matchOutcome.suggestions.map((s) => ({
        id: s.id,
        name: s.name,
        neighborhood: s.neighborhood,
        cuisine: s.cuisine
      }));
    }

    const geoQuery = (result.placeQuery || title || note || "").trim();
    if (!result.matchedVenueId && geoQuery.length >= 3) {
      const geoKey = geoQuery.toLowerCase();
      let cachedGeo = getBoundedCache(photonCache, geoKey);
      if (cachedGeo === undefined) {
        cachedGeo = null;
        try {
          const q = `${geoQuery} Sydney NSW Australia`;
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
            if (coords && isWithinSydneyBounds(coords[1], coords[0])) {
              const p = feat.properties || {};
              cachedGeo = {
                name: String(p.name || geoQuery).slice(0, 120),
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
      } else if (
        mapsLat !== undefined &&
        mapsLng !== undefined &&
        isWithinSydneyBounds(mapsLat, mapsLng)
      ) {
        result.geocodedCandidate = {
          name: geoQuery.slice(0, 120),
          address: "Sydney NSW",
          lat: mapsLat,
          lng: mapsLng
        };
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
